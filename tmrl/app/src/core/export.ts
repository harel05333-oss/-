import type { StepResult, TrackPoint } from './engine';
import { STEP_NAMES, type FlatStep } from './expand';
import { formatClock, formatDistance, formatPace } from './format';
import type { Exercise, Locale, StrengthBlock } from './types';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A GPX 1.1 file of the run, for the Strava upload. */
export function buildGpx(title: string, startedAtMs: number, track: TrackPoint[]): string {
  const pts = track
    .map(([sec, lat, lon, alt]) => {
      const time = new Date(startedAtMs + sec * 1000).toISOString();
      const ele = alt != null ? `<ele>${alt.toFixed(1)}</ele>` : '';
      return `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}">${ele}<time>${time}</time></trkpt>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TMRL" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${esc(title)}</name><time>${new Date(startedAtMs).toISOString()}</time></metadata>
<trk><name>${esc(title)}</name><type>running</type><trkseg>
${pts}
</trkseg></trk>
</gpx>
`;
}

export interface LoggedSet {
  blockIndex: number;
  exerciseIndex: number;
  setIndex: number;
  reps?: number | null;
  weightKg?: number | null;
  seconds?: number | null;
  done: boolean;
}

const FOOTER = 'Built in TMRL';

/** Strava description for a run: one line per step with what actually happened. */
export function runDescription(steps: FlatStep[], results: StepResult[], locale: Locale, coachNote?: string): string {
  const lines: string[] = [];
  if (coachNote) lines.push(coachNote, '');
  for (const r of results) {
    const s = steps[r.index];
    if (!s) continue;
    const name = STEP_NAMES[locale][s.kind];
    const rep = s.rep ? ` ${s.rep.n}/${s.rep.of}` : '';
    const dist = r.distance > 0 ? formatDistance(r.distance, locale) : '';
    const pace = r.pace ? ` @ ${formatPace(r.pace)}/${locale === 'he' ? 'ק"מ' : 'km'}` : '';
    lines.push(`${name}${rep}: ${[dist, formatClock(r.seconds)].filter(Boolean).join(' · ')}${pace}`);
  }
  lines.push('', FOOTER);
  return lines.join('\n');
}

/** Strava description for strength work: exercise, then sets as reps×weight. */
export function strengthDescription(
  blocks: StrengthBlock[],
  logged: LoggedSet[],
  exercises: Map<string, Exercise>,
  locale: Locale,
  blockIndexes: number[],
): string {
  const lines: string[] = [];
  blocks.forEach((block, bi) => {
    const blockIndex = blockIndexes[bi];
    block.exercises.forEach((ex, ei) => {
      const info = exercises.get(ex.exerciseId);
      const name = info ? (locale === 'he' ? info.name_he : info.name_en) : ex.exerciseId;
      const sets = logged
        .filter((l) => l.blockIndex === blockIndex && l.exerciseIndex === ei && l.done)
        .sort((a, b) => a.setIndex - b.setIndex)
        .map((l) => {
          if (l.seconds) return `${l.seconds}s${l.weightKg ? `×${l.weightKg}kg` : ''}`;
          return `${l.reps ?? 0}${l.weightKg ? `×${l.weightKg}kg` : ''}`;
        });
      if (sets.length) lines.push(`${name}: ${sets.join(', ')}`);
    });
  });
  lines.push('', FOOTER);
  return lines.join('\n');
}
