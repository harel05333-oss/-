// The starter gallery: classic sessions the coach adds to their library with one tap,
// then edits like any other template.
import type { Block, Duration, RunNode, RunStep, StepKind, StrengthExercise, Target, Workout } from './types';

let counter = 0;
/** Short unique id for blocks and steps. */
export function uid(): string {
  counter = (counter + 1) % 1e6;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const m = (meters: number): Duration => ({ kind: 'distance', meters });
const s = (seconds: number): Duration => ({ kind: 'time', seconds });
const zone = (z: 1 | 2 | 3 | 4 | 5): Target => ({ kind: 'zone', zone: z });
/** Adds an expected effort (RPE) to a step. */
const at = (s: RunStep, min: number, max: number): RunStep => ({ ...s, effort: { min, max } });

export function step(kind: StepKind, duration: Duration, target: Target = { kind: 'none' }, note?: string): RunStep {
  return { type: 'step', id: uid(), kind, duration, target, ...(note ? { note } : {}) };
}
const repeat = (times: number, children: RunNode[]): RunNode => ({ type: 'repeat', id: uid(), times, children });
const warm = (min = 15) => at(step('warmup', s(min * 60), zone(1)), 2, 3);
const cool = (min = 10) => at(step('cooldown', s(min * 60), zone(1)), 2, 3);
const ex = (exerciseId: string, sets: number, reps: number, extra: Partial<StrengthExercise> = {}): StrengthExercise => ({
  exerciseId,
  sets: Array.from({ length: sets }, () => ({ reps })),
  ...extra,
});

export function starterTemplates(): Workout[] {
  return [
    {
      title: '6×400 / 200',
      sport: 'run',
      category: 'intervals',
      targetRpe: { min: 7, max: 8 },
      blocks: [warm(), repeat(6, [at(step('interval', m(400), zone(5)), 8, 9), at(step('recovery', m(200), zone(1)), 2, 3)]), cool()],
    },
    {
      title: 'סולם 400-600-800-600-400',
      sport: 'run',
      category: 'intervals',
      targetRpe: { min: 7, max: 8 },
      blocks: [
        warm(),
        ...[400, 600, 800, 600, 400].flatMap((d, i, a) => [
          at(step('interval', m(d), zone(5)), 8, 9),
          ...(i < a.length - 1 ? [at(step('recovery', m(200), zone(1)), 2, 3)] : []),
        ]),
        cool(),
      ],
    },
    {
      title: '5×1000',
      sport: 'run',
      category: 'intervals',
      targetRpe: { min: 7, max: 8 },
      blocks: [warm(), repeat(5, [at(step('interval', m(1000), zone(4)), 7, 8), step('rest', s(90))]), cool()],
    },
    {
      title: 'טמפו 3×10 דק׳',
      sport: 'run',
      category: 'tempo',
      targetRpe: { min: 6, max: 7 },
      blocks: [warm(), repeat(3, [at(step('interval', s(600), zone(3)), 6, 7), at(step('recovery', s(120), zone(1)), 2, 3)]), cool()],
    },
    {
      title: 'מתגברת 8 ק"מ',
      sport: 'run',
      category: 'progression',
      targetRpe: { min: 5, max: 7 },
      blocks: [
        at(step('warmup', m(1000), zone(1)), 2, 3),
        { type: 'progression', id: uid(), totalMeters: 6000, segmentMeters: 1000, mode: 'zone', fromZone: 2, toZone: 4 },
        at(step('cooldown', m(1000), zone(1)), 2, 3),
      ],
    },
    {
      title: 'פארטלק 10×1/1',
      sport: 'run',
      category: 'fartlek',
      targetRpe: { min: 6, max: 7 },
      blocks: [warm(), repeat(10, [at(step('interval', s(60)), 7, 8), at(step('recovery', s(60)), 2, 3)]), cool()],
    },
    {
      title: 'עליות 8×45″',
      sport: 'run',
      category: 'hills',
      targetRpe: { min: 7, max: 8 },
      blocks: [warm(), repeat(8, [at(step('interval', s(45), { kind: 'none' }, 'עלייה חזקה'), 8, 9), at(step('recovery', { kind: 'open' }, { kind: 'none' }, 'ירידה בהליכה – לחץ Lap בתחתית'), 1, 2)]), cool()],
    },
    {
      title: 'ריצה קלה 45 דק׳',
      sport: 'run',
      category: 'easy',
      targetRpe: { min: 2, max: 4 },
      blocks: [at(step('interval', s(45 * 60), zone(2)), 3, 4)],
    },
    {
      title: 'ארוכה 16 ק"מ',
      sport: 'run',
      category: 'long',
      targetRpe: { min: 3, max: 5 },
      blocks: [at(step('interval', m(16000), zone(2)), 3, 5)],
    },
    {
      title: 'כוח רגליים לרצים',
      sport: 'strength',
      category: 'strength',
      targetRpe: { min: 6, max: 8 },
      blocks: [
        { type: 'strength', id: uid(), format: 'straight', exercises: [ex('back-squat', 4, 6, { restSec: 120, rir: 2, rpe: 8 })] },
        { type: 'strength', id: uid(), format: 'straight', exercises: [ex('romanian-deadlift', 3, 8, { restSec: 90, rir: 2, rpe: 7, tempo: '3-1-1-0' })] },
        {
          type: 'strength',
          id: uid(),
          format: 'superset',
          rounds: 3,
          restAfterRoundSec: 60,
          exercises: [ex('bulgarian-split-squat', 3, 8), ex('calf-raise', 3, 15)],
        },
        { type: 'strength', id: uid(), format: 'circuit', rounds: 2, restAfterRoundSec: 45, exercises: [{ exerciseId: 'plank', sets: [{ seconds: 45 }, { seconds: 45 }] }, ex('dead-bug', 2, 10)] },
      ],
    },
    {
      title: 'פליאומטריקה',
      sport: 'strength',
      category: 'strength',
      targetRpe: { min: 5, max: 7 },
      blocks: [
        { type: 'strength', id: uid(), format: 'circuit', rounds: 3, restAfterRoundSec: 90, exercises: [ex('pogo-hops', 3, 20), ex('squat-jump', 3, 6), ex('bounding', 3, 10), ex('single-leg-hop', 3, 8)] },
      ],
    },
    {
      title: 'EMOM ליבה 12 דק׳',
      sport: 'strength',
      category: 'strength',
      targetRpe: { min: 6, max: 7 },
      blocks: [{ type: 'strength', id: uid(), format: 'emom', durationSec: 720, exercises: [ex('kettlebell-swing', 1, 15), ex('dead-bug', 1, 12), ex('side-plank', 1, 10)] }],
    },
    {
      title: 'היברידי: ריצה + כוח',
      sport: 'mixed',
      category: 'mixed',
      targetRpe: { min: 7, max: 8 },
      blocks: [
        warm(10),
        { type: 'strength', id: uid(), format: 'fortime', rounds: 3, durationSec: 1800, exercises: [ex('wall-ball', 3, 20), ex('burpee-broad-jump', 3, 10), { exerciseId: 'farmers-carry', sets: [{ seconds: 40 }, { seconds: 40 }, { seconds: 40 }] }] } as Block,
        at(step('interval', m(1000), zone(4)), 8, 8),
        cool(5),
      ],
    },
  ];
}
