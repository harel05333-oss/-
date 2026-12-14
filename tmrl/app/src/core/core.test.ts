/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cueFor } from './cues';
import { RunEngine, haversine, type GpsSample } from './engine';
import { describeRunBlocks, estimateTotals, expandRun } from './expand';
import { buildGpx, runDescription } from './export';
import { addDays, formatDistance, formatPace, parseClock, parsePace, weekStart } from './format';
import { describeSet, expandStrength, volumeKg } from './strength';
import type { AthleteZones, Block } from './types';
import { thresholdFrom5k, zonesFromThreshold } from './zones';
import { starterTemplates } from './starters';
import { describeEffort } from './rpe';

const zones: AthleteZones = {
  1: { fast: 380, slow: 420 },
  2: { fast: 340, slow: 375 },
  3: { fast: 300, slow: 320 },
  4: { fast: 270, slow: 285 },
  5: { fast: 245, slow: 255 },
};

const sixBy400: Block[] = [
  { type: 'step', id: 'wu', kind: 'warmup', duration: { kind: 'distance', meters: 2000 }, target: { kind: 'zone', zone: 2 } },
  {
    type: 'repeat',
    id: 'r',
    times: 6,
    children: [
      { type: 'step', id: 'on', kind: 'interval', duration: { kind: 'distance', meters: 400 }, target: { kind: 'zone', zone: 5 } },
      { type: 'step', id: 'off', kind: 'recovery', duration: { kind: 'distance', meters: 200 }, target: { kind: 'zone', zone: 1 } },
    ],
  },
  { type: 'step', id: 'cd', kind: 'cooldown', duration: { kind: 'time', seconds: 600 }, target: { kind: 'none' } },
];

/** Straight-line samples heading north at a steady pace, one per second. */
function samples(fromM: number, toM: number, secPerKm: number, t0: number): GpsSample[] {
  const out: GpsSample[] = [];
  const mPerSec = 1000 / secPerKm;
  const metersPerDegLat = 111_195;
  for (let i = 0; fromM + i * mPerSec <= toM; i++) {
    const m = fromM + i * mPerSec;
    out.push({ t: t0 + i * 1000, lat: 32 + m / metersPerDegLat, lon: 34.8, alt: 10, accuracy: 5 });
  }
  return out;
}

describe('format', () => {
  it('formats and parses paces', () => {
    expect(formatPace(250)).toBe('4:10');
    expect(parsePace('4:10')).toBe(250);
    expect(parsePace('4.05')).toBe(245);
    expect(parsePace('4:75')).toBeNull();
  });
  it('formats distances', () => {
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(5000)).toBe('5 km');
    expect(formatDistance(1500, 'he')).toBe('1.5 ק"מ');
  });
  it('starts weeks on Sunday', () => {
    // 2026-12-16 is a Wednesday.
    expect(weekStart(new Date('2026-12-16T12:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-13');
    expect(addDays('2026-12-13', 6)).toBe('2026-12-19');
  });
});

describe('expandRun', () => {
  it('unrolls repeats with rep numbers and athlete paces', () => {
    const steps = expandRun(sixBy400, zones);
    expect(steps).toHaveLength(1 + 12 + 1);
    expect(steps[1]).toMatchObject({ kind: 'interval', rep: { n: 1, of: 6 }, pace: zones[5] });
    expect(steps[12]).toMatchObject({ kind: 'recovery', rep: { n: 6, of: 6 } });
    expect(steps.map((s) => s.index)).toEqual(steps.map((_, i) => i));
  });

  it('handles nested repeats', () => {
    const nested: Block[] = [
      {
        type: 'repeat',
        id: 'outer',
        times: 2,
        children: [
          {
            type: 'repeat',
            id: 'inner',
            times: 4,
            children: [{ type: 'step', id: 'a', kind: 'interval', duration: { kind: 'distance', meters: 400 }, target: { kind: 'none' } }],
          },
          { type: 'step', id: 'b', kind: 'rest', duration: { kind: 'time', seconds: 180 }, target: { kind: 'none' } },
        ],
      },
    ];
    const steps = expandRun(nested, null);
    expect(steps).toHaveLength(10);
    expect(steps[4]).toMatchObject({ kind: 'rest' });
  });

  it('splits a pace progression into faster segments', () => {
    const steps = expandRun(
      [{ type: 'progression', id: 'p', totalMeters: 8000, segmentMeters: 2000, mode: 'pace', startPace: 330, stepSec: 10 }],
      null,
    );
    expect(steps).toHaveLength(4);
    expect(steps.map((s) => s.pace)).toEqual([
      { fast: 325, slow: 335 },
      { fast: 315, slow: 325 },
      { fast: 305, slow: 315 },
      { fast: 295, slow: 305 },
    ]);
  });

  it('spreads a zone progression from Z2 to Z4', () => {
    const steps = expandRun(
      [{ type: 'progression', id: 'p', totalMeters: 8000, segmentMeters: 2000, mode: 'zone', fromZone: 2, toZone: 4 }],
      zones,
    );
    expect(steps.map((s) => s.zone)).toEqual([2, 3, 3, 4]);
  });

  it('keeps the last short segment of an uneven progression', () => {
    const steps = expandRun(
      [{ type: 'progression', id: 'p', totalMeters: 5000, segmentMeters: 2000, mode: 'pace', startPace: 300, stepSec: 5 }],
      null,
    );
    expect(steps.map((s) => (s.duration.kind === 'distance' ? s.duration.meters : 0))).toEqual([2000, 2000, 1000]);
  });

  it('estimates totals and describes blocks', () => {
    const steps = expandRun(sixBy400, zones);
    const t = estimateTotals(steps);
    expect(t.meters).toBeGreaterThan(5600);
    expect(t.seconds).toBeGreaterThan(1500);
    expect(describeRunBlocks(sixBy400, 'en')[1]).toBe('6×(400 m Z5 + Recovery 200 m Z1)');
  });
});

describe('RunEngine', () => {
  it('walks distance steps from GPS and records results', () => {
    const steps = expandRun(
      [
        { type: 'step', id: 'a', kind: 'warmup', duration: { kind: 'distance', meters: 500 }, target: { kind: 'none' } },
        { type: 'step', id: 'b', kind: 'interval', duration: { kind: 'distance', meters: 400 }, target: { kind: 'pace', fast: 240, slow: 260 } },
      ],
      null,
    );
    const e = new RunEngine(steps);
    const t0 = 1_000_000;
    const events = [...e.start(t0)];
    for (const s of samples(0, 950, 250, t0)) events.push(...e.addSample(s));
    const kinds = events.map((ev) => ev.type);
    expect(kinds.filter((k) => k === 'stepStart')).toHaveLength(2);
    expect(kinds).toContain('finished');
    expect(e.results).toHaveLength(2);
    expect(e.results[0].distance).toBeGreaterThanOrEqual(500);
    expect(e.results[0].distance).toBeLessThan(510);
    expect(e.results[1].pace).toBeGreaterThan(240);
    expect(e.results[1].pace).toBeLessThan(260);
  });

  it('ends time steps on tick with a 3-2-1 countdown', () => {
    const steps = expandRun(
      [
        { type: 'step', id: 'a', kind: 'rest', duration: { kind: 'time', seconds: 10 }, target: { kind: 'none' } },
        { type: 'step', id: 'b', kind: 'interval', duration: { kind: 'open' }, target: { kind: 'none' } },
      ],
      null,
    );
    const e = new RunEngine(steps);
    e.start(0);
    const events = [];
    for (let s = 1; s <= 11; s++) events.push(...e.tick(s * 1000));
    expect(events.filter((ev) => ev.type === 'countdown').map((ev) => (ev as { seconds: number }).seconds)).toEqual([3, 2, 1]);
    expect(e.stepIndex).toBe(1);
    expect(e.lap(20_000).map((ev) => ev.type)).toEqual(['finished']);
  });

  it('does not count time or distance while paused', () => {
    const steps = expandRun([{ type: 'step', id: 'a', kind: 'interval', duration: { kind: 'open' }, target: { kind: 'none' } }], null);
    const e = new RunEngine(steps);
    e.start(0);
    e.pause(10_000);
    e.resume(70_000);
    expect(e.activeSec(80_000)).toBe(20);
  });

  it('ignores GPS jumps and poor fixes', () => {
    const steps = expandRun([{ type: 'step', id: 'a', kind: 'interval', duration: { kind: 'open' }, target: { kind: 'none' } }], null);
    const e = new RunEngine(steps);
    e.start(0);
    e.addSample({ t: 0, lat: 32, lon: 34.8, accuracy: 5 });
    e.addSample({ t: 1000, lat: 32.01, lon: 34.8, accuracy: 5 }); // 1.1 km in a second
    e.addSample({ t: 2000, lat: 32.00003, lon: 34.8, accuracy: 80 });
    expect(e.distance).toBe(0);
  });

  it('warns when the pace stays out of the window', () => {
    const steps = expandRun(
      [{ type: 'step', id: 'a', kind: 'interval', duration: { kind: 'distance', meters: 3000 }, target: { kind: 'pace', fast: 240, slow: 250 } }],
      null,
    );
    const e = new RunEngine(steps, { paceAlertSec: 10 });
    e.start(0);
    const events = samples(0, 600, 300, 0).flatMap((s) => e.addSample(s));
    const alerts = events.filter((ev) => ev.type === 'pace');
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]).toMatchObject({ status: 'slow' });
  });

  it('turns distance into time on a treadmill', () => {
    const steps = expandRun(
      [{ type: 'step', id: 'a', kind: 'interval', duration: { kind: 'distance', meters: 1000 }, target: { kind: 'pace', fast: 290, slow: 310 } }],
      null,
    );
    const e = new RunEngine(steps, { treadmill: true });
    expect(e.steps[0].duration).toEqual({ kind: 'time', seconds: 300 });
  });

  it('measures distance correctly', () => {
    expect(haversine({ lat: 32, lon: 34.8 }, { lat: 32.009, lon: 34.8 })).toBeCloseTo(1000.8, 0);
  });
});

describe('cues', () => {
  it('announces the end of one step and the start of the next', () => {
    const steps = expandRun(sixBy400, zones);
    const cue = cueFor({ type: 'stepStart', step: steps[1], previous: steps[0] }, 'en');
    expect(cue?.text).toBe('Warm up completed. Interval 1 of 6 started. 400 meters at 4 05 to 4 15.');
    expect(cue?.buzz).toBe('long');
    const he = cueFor({ type: 'stepStart', step: steps[2], previous: steps[1] }, 'he');
    expect(he?.text).toContain('אינטרוול הסתיים');
    expect(he?.buzz).toBe('double');
  });
});

describe('strength', () => {
  it('orders a superset round by round with rest after each round', () => {
    const items = expandStrength([
      {
        type: 'strength',
        id: 's',
        format: 'superset',
        rounds: 3,
        restAfterRoundSec: 90,
        exercises: [
          { exerciseId: 'squat', sets: [{ reps: 8, weightKg: 60 }] },
          { exerciseId: 'pullup', sets: [{ reps: 6, bodyweight: true }] },
        ],
      },
    ]);
    expect(items).toHaveLength(6);
    expect(items.map((i) => (i.kind === 'set' ? i.restAfterSec : -1))).toEqual([0, 90, 0, 90, 0, 90]);
  });

  it('keeps AMRAP as one timed piece', () => {
    const items = expandStrength([{ type: 'strength', id: 'a', format: 'amrap', durationSec: 720, exercises: [] }]);
    expect(items).toEqual([{ kind: 'timed', blockIndex: 0, format: 'amrap', durationSec: 720, rounds: undefined }]);
  });

  it('sums volume and describes sets', () => {
    expect(volumeKg([{ reps: 8, weightKg: 60, done: true }, { reps: 8, weightKg: 60, done: false }])).toBe(480);
    expect(describeSet({ reps: 8, repsMax: 10, weightKg: 40 }, 'en')).toBe('8–10 × 40 kg');
  });
});

describe('export', () => {
  it('builds a GPX file and a step-by-step description', () => {
    const gpx = buildGpx('6×400 <intervals>', Date.UTC(2026, 11, 14, 5), [[0, 32, 34.8, 10, 0], [5, 32.0001, 34.8, 11, 11]]);
    expect(gpx).toContain('<trkpt lat="32.0000000" lon="34.8000000"><ele>10.0</ele><time>2026-12-14T05:00:00.000Z</time>');
    expect(gpx).toContain('6×400 &lt;intervals&gt;');
    const steps = expandRun(sixBy400, zones);
    const text = runDescription(steps, [{ index: 1, start: 0, end: 98, distance: 400, seconds: 98, gain: 0, loss: 0, pace: 245, cutShort: false }], 'en');
    expect(text).toContain('Interval 1/6: 400 m · 1:38 @ 4:05/km');
    expect(text).toContain('Built in TMRL');
  });
});


describe('zones', () => {
  it('suggests touching, ordered bands around threshold', () => {
    const z = zonesFromThreshold(240);
    expect(z[4].fast).toBeLessThan(240);
    expect(z[4].slow).toBeGreaterThan(240);
    expect(z[2].fast).toBe(z[3].slow);
    expect(z[5].fast).toBeLessThan(z[1].slow);
    expect(thresholdFrom5k(230)).toBe(239);
  });
});


describe('parseClock', () => {
  it('reads minutes, m:ss and h:mm:ss', () => {
    expect(parseClock('10')).toBe(600);
    expect(parseClock('1:30')).toBe(90);
    expect(parseClock('4.15')).toBe(255);
    expect(parseClock('1:05:00')).toBe(3900);
    expect(parseClock('1:75')).toBeNull();
    expect(parseClock('abc')).toBeNull();
  });
});


describe('starter templates', () => {
  const seed = readFileSync(new URL('../../../supabase/migrations/0002_seed_exercises.sql', import.meta.url), 'utf8');
  const ids = new Set([...seed.matchAll(/^\('([a-z0-9-]+)'/gm)].map((m) => m[1]));

  it('all expand, have sane estimates and use seeded exercises', () => {
    expect(ids.size).toBeGreaterThan(40);
    for (const w of starterTemplates()) {
      const run = expandRun(w.blocks, null);
      const strength = expandStrength(w.blocks);
      expect(run.length + strength.length, w.title).toBeGreaterThan(0);
      if (w.sport !== 'strength') expect(estimateTotals(run).meters, w.title).toBeGreaterThan(1000);
      for (const b of w.blocks) {
        if (b.type === 'strength') for (const e of b.exercises) expect(ids.has(e.exerciseId), e.exerciseId).toBe(true);
      }
    }
  });

  it('ladder starter has rungs with recoveries between', () => {
    const ladder = starterTemplates().find((w) => w.title.includes('סולם'))!;
    const kinds = expandRun(ladder.blocks, null).map((s) => s.kind);
    expect(kinds.filter((k) => k === 'interval')).toHaveLength(5);
    expect(kinds.filter((k) => k === 'recovery')).toHaveLength(4);
  });
});

describe('effort', () => {
  it('a step effort reaches the player and the voice cue', () => {
    const blocks: Block[] = [
      { type: 'step', id: 'a', kind: 'interval', duration: { kind: 'distance', meters: 400 }, target: { kind: 'none' }, effort: { min: 7, max: 8 } },
    ];
    const [s] = expandRun(blocks, null);
    expect(s.rpe).toEqual({ min: 7, max: 8 });
    expect(describeRunBlocks(blocks, 'en')[0]).toContain('RPE 7–8');
    expect(describeEffort({ min: 3, max: 3 }, 'he')).toBe('RPE 3 · קל');
  });

  it('every starter run step has an effort or a rest', () => {
    for (const w of starterTemplates()) {
      for (const s of expandRun(w.blocks, null)) expect(s.rpe || s.kind === 'rest', `${w.title} ${s.kind}`).toBeTruthy();
    }
  });
});


import { parseVideoLink } from './video';

describe('video links', () => {
  it('reads every common YouTube form', () => {
    for (const l of [
      'https://www.youtube.com/watch?v=aclHkVaku9U',
      'https://youtu.be/aclHkVaku9U?t=3',
      'https://m.youtube.com/watch?v=aclHkVaku9U&list=x',
      'https://www.youtube.com/shorts/aclHkVaku9U',
      'https://www.youtube.com/embed/aclHkVaku9U',
    ]) {
      const v = parseVideoLink(l);
      expect(v.kind, l).toBe('youtube');
      if (v.kind === 'youtube') expect(v.embed).toContain('/embed/aclHkVaku9U?autoplay=1&mute=1&loop=1&playlist=aclHkVaku9U');
    }
  });
  it('reads Vimeo, including unlisted links', () => {
    const a = parseVideoLink('https://vimeo.com/123456789');
    expect(a.kind === 'vimeo' && a.embed.startsWith('https://player.vimeo.com/video/123456789?autoplay=1')).toBe(true);
    const b = parseVideoLink('https://vimeo.com/123456789/abcdef1234');
    expect(b.kind === 'vimeo' && b.embed.includes('h=abcdef1234')).toBe(true);
    expect(parseVideoLink('https://player.vimeo.com/video/42?h=ff').kind).toBe('vimeo');
  });
  it('plays files directly and leaves the rest for the browser', () => {
    expect(parseVideoLink('https://x.test/a.mp4').kind).toBe('file');
    expect(parseVideoLink('https://example.com/page').kind).toBe('other');
    expect(parseVideoLink('not a link').kind).toBe('other');
  });
});

describe('formatDistance', () => {
  it('drops trailing zeros and a bare dot', async () => {
    const { formatDistance } = await import('./format');
    expect(formatDistance(44040)).toBe('44 km');
    expect(formatDistance(7420)).toBe('7.42 km');
    expect(formatDistance(7400)).toBe('7.4 km');
    expect(formatDistance(10500)).toBe('10.5 km');
    expect(formatDistance(800)).toBe('800 m');
  });
});
