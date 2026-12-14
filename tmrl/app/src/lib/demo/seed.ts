// Sample data for the demo: a coach, five athletes, five weeks of training
// (three past, this one, next), results with splits and routes, chat.
import { estimatePace, expandRun } from '../../core/expand';
import { starterTemplates } from '../../core/starters';
import type { AthleteZones, StrengthBlock, Workout } from '../../core/types';
import { zonesFromThreshold } from '../../core/zones';
import { workoutRow } from '../workouts';
import exercises from './exercises.json';

export type Row = Record<string, any>;
export type Db = Record<string, Row[]>;

export const DEMO_COACH = 'c0000000-0000-4000-8000-000000000001';
const id = (n: number) => `a0000000-0000-4000-8000-00000000000${n}`;

const ATHLETES = [
  { id: id(1), name: 'נועה לוי', threshold: 270, hybrid: false },
  { id: id(2), name: 'איתי כהן', threshold: 255, hybrid: true },
  { id: id(3), name: 'מאיה פרץ', threshold: 300, hybrid: false },
  { id: id(4), name: 'דניאל אברהם', threshold: 285, hybrid: true },
  { id: id(5), name: 'שירה מזרחי', threshold: 315, hybrid: false },
];

/** Same numbers every time, so the demo looks the same for everyone. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function addDays(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
}

let n = 0;
const uuid = () => `d0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

export function buildSeed(): Db {
  n = 0;
  const rand = rng(42);
  const today = new Date();
  const todayStr = ymd(today);
  const thisWeek = addDays(todayStr, -today.getDay());
  const templates = starterTemplates();
  const byTitle = (i: number) => templates[i];

  const db: Db = {
    profiles: [
      { id: DEMO_COACH, role: 'coach', full_name: 'הראל', locale: 'he', coach_id: null, push_token: null, notify_on_complete: true, can_move_workouts: true },
      ...ATHLETES.map((a) => ({ id: a.id, role: 'athlete', full_name: a.name, locale: 'he', coach_id: DEMO_COACH, push_token: null, notify_on_complete: true, can_move_workouts: true })),
    ],
    coach_invites: [{ code: 'TMRL2026', coach_id: DEMO_COACH, created_at: new Date().toISOString(), used_by: null, used_at: null }],
    exercises: exercises as Row[],
    workout_templates: templates.map((t) => ({
      id: uuid(),
      coach_id: DEMO_COACH,
      ...workoutRow(t, null),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })),
    weeks: [],
    athlete_zones: [],
    planned_workouts: [],
    completed_workouts: [],
    workout_tracks: [],
    set_logs: [],
    comments: [],
  };

  ATHLETES.forEach((a, ai) => {
    const zones = zonesFromThreshold(a.threshold);
    db.athlete_zones.push({ athlete_id: a.id, zones, threshold: a.threshold, updated_at: new Date().toISOString() });

    for (let w = -3; w <= 1; w++) {
      const ws = addDays(thisWeek, w * 7);
      // Next week is ready for some athletes and still a draft for others.
      const published = w < 1 || ai % 2 === 0;
      db.weeks.push({
        athlete_id: a.id,
        week_start: ws,
        note: w === 0 ? 'שבוע בנייה. שומרים על הקלות קלות באמת, ומשקיעים באינטרוולים.' : null,
        published_at: published ? new Date().toISOString() : null,
      });
      const plan: [number, number][] = [
        [0, 7],
        [1, 9],
        [2, [0, 2, 1, 5, 0][w + 3]],
        [4, [3, 6, 4, 3, 6][w + 3]],
        [5, 8],
      ];
      if (a.hybrid) plan.push([3, 12]);
      else if (ai % 2 === 0) plan.push([3, 11]);

      for (const [dow, ti] of plan) {
        const t = byTitle(ti);
        const day = addDays(ws, dow);
        const pw: Row = {
          id: uuid(),
          athlete_id: a.id,
          day,
          position: 0,
          template_id: db.workout_templates[ti].id,
          ...workoutRow(t, zones),
          coach_note: ti === 2 ? 'לא לפתוח מהר מדי את החזרה הראשונה.' : null,
          status: 'planned',
          moved_from: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        db.planned_workouts.push(pw);
        if (day >= todayStr) continue;
        // The past: most workouts done, a few missed.
        if (rand() < 0.12 + ai * 0.03) {
          pw.status = 'missed';
          continue;
        }
        complete(db, a.id, pw, t, zones, day, rand, ai === 2 && w === 0 && dow === 4);
      }
    }
  });

  // Chat.
  const chat = (athlete: string, from: string, body: string, minsAgo: number, read = true) =>
    db.comments.push({
      id: uuid(),
      athlete_id: athlete,
      planned_id: null,
      author_id: from,
      body,
      created_at: new Date(Date.now() - minsAgo * 60000).toISOString(),
      read_at: read ? new Date().toISOString() : null,
    });
  chat(id(1), DEMO_COACH, 'היי נועה, השבוע מעלים קצת את הנפח. תעדכני איך הרגליים.', 60 * 26);
  chat(id(1), id(1), 'מרגישה טוב! האינטרוולים של אתמול היו קשים אבל עמדתי בקצבים 💪', 60 * 20);
  chat(id(1), DEMO_COACH, 'מעולה, ככה בדיוק. ביום חמישי טמפו, לא להגזים בחימום.', 60 * 19);
  chat(id(3), id(3), 'הרגשתי כאב בשוק הימנית בסוף הריצה, לעשות משהו?', 90, false);
  chat(id(2), id(2), 'אפשר להזיז את הכוח לרביעי השבוע?', 300, false);
  return db;
}

function complete(db: Db, athlete: string, pw: Row, t: Workout, zones: AthleteZones, day: string, rand: () => number, pain: boolean) {
  const [y, m, d] = day.split('-').map(Number);
  const start = new Date(y, m - 1, d, 6, 15 + Math.floor(rand() * 60));
  const cid = `e${pw.id.slice(1)}`;
  const base: Row = {
    id: cid,
    planned_id: pw.id,
    athlete_id: athlete,
    title: pw.title,
    treadmill: false,
    distance_m: null,
    moving_s: null,
    elev_gain_m: null,
    elev_loss_m: null,
    avg_pace: null,
    step_results: [],
    steps_snapshot: [],
    timed_results: [],
    volume_kg: null,
    rpe: 5 + Math.floor(rand() * 4),
    feeling: 3 + Math.floor(rand() * 3),
    note: pain ? 'כאב קל בשוק בקילומטר האחרון' : null,
    pain,
    strava_status: 'done',
    strava_activity_id: null,
    strava_error: null,
    strava_description: null,
    created_at: start.toISOString(),
  };
  const strength = t.blocks.filter((b): b is StrengthBlock => b.type === 'strength');
  let seconds = 0;
  if (strength.length < t.blocks.length) {
    // Running part: each step at its target pace, give or take.
    const steps = expandRun(t.blocks, zones);
    const easy = (zones[2].fast + zones[2].slow) / 2;
    const results: Row[] = [];
    let dist = 0;
    let gain = 0;
    for (const s of steps) {
      if (s.kind === 'rest') {
        const sec = s.duration.kind === 'time' ? s.duration.seconds : 60;
        results.push({ index: s.index, start: seconds, end: seconds + sec, distance: 0, seconds: sec, gain: 0, loss: 0, pace: null, cutShort: false });
        seconds += sec;
        continue;
      }
      const pace = Math.round(estimatePace(s, easy) * (0.97 + rand() * 0.06));
      let meters: number;
      let sec: number;
      if (s.duration.kind === 'distance') {
        meters = s.duration.meters;
        sec = Math.round((meters / 1000) * pace);
      } else {
        sec = s.duration.kind === 'time' ? s.duration.seconds : 600;
        meters = Math.round((sec / pace) * 1000);
      }
      const g = Math.round(meters / 400);
      results.push({ index: s.index, start: seconds, end: seconds + sec, distance: meters, seconds: sec, gain: g, loss: g, pace, cutShort: false });
      dist += meters;
      gain += g;
      seconds += sec;
    }
    Object.assign(base, {
      distance_m: dist,
      moving_s: seconds,
      elev_gain_m: gain,
      elev_loss_m: gain,
      avg_pace: dist ? Math.round(seconds / (dist / 1000)) : null,
      step_results: results,
      steps_snapshot: steps,
    });
    db.workout_tracks.push({ completed_id: cid, points: track(results) });
  }
  let volume = 0;
  t.blocks.forEach((b, bi) => {
    if (b.type !== 'strength') return;
    b.exercises.forEach((e, ei) =>
      e.sets.forEach((s, si) => {
        const reps = s.reps ?? null;
        const kg = s.weightKg ?? (s.bodyweight || s.seconds ? null : 20 + Math.round(rand() * 6) * 5);
        if (reps && kg) volume += reps * kg;
        db.set_logs.push({
          id: uuid(),
          completed_id: cid,
          exercise_id: e.exerciseId,
          block_index: bi,
          exercise_index: ei,
          set_index: si,
          planned: s,
          reps,
          weight_kg: kg,
          seconds: s.seconds ?? null,
          done: true,
        });
      }),
    );
    seconds += (b.durationSec ?? 0) || b.exercises.length * 240;
  });
  base.sport = pw.sport;
  base.volume_kg = volume || null;
  if (!base.moving_s) base.moving_s = seconds;
  base.ended_at = new Date(start.getTime() + seconds * 1000).toISOString();
  base.started_at = start.toISOString();
  db.completed_workouts.push(base);
  pw.status = 'completed';
}

/** A loop in Park HaYarkon, one point every 10 s: [sec, lat, lon, alt, dist]. */
function track(results: Row[]): number[][] {
  const pts: number[][] = [];
  const lap = 3200;
  let dist = 0;
  for (const r of results) {
    const steps = Math.max(1, Math.round(r.seconds / 10));
    for (let i = 0; i < steps; i++) {
      const sec = r.start + (i * r.seconds) / steps;
      const th = (dist / lap) * 2 * Math.PI;
      pts.push([Math.round(sec), 32.1005 + 0.0045 * Math.sin(th), 34.8085 + 0.0062 * Math.cos(th) * (1 + 0.25 * Math.sin(3 * th)), 12 + 6 * Math.sin(2 * th), Math.round(dist)]);
      dist += r.distance / steps;
    }
  }
  return pts;
}
