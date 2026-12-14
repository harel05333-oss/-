import type { Block, SetSpec, StrengthBlock } from './types';

/** One set the athlete does, in order, with the rest that follows it. */
export interface SetItem {
  kind: 'set';
  blockIndex: number;
  exerciseIndex: number;
  setIndex: number;
  /** Round number (1-based) for supersets and circuits. */
  round?: number;
  rounds?: number;
  spec: SetSpec;
  restAfterSec: number;
}

/** AMRAP, EMOM and For Time run as one timed piece with all their exercises on screen. */
export interface TimedItem {
  kind: 'timed';
  blockIndex: number;
  format: 'amrap' | 'emom' | 'fortime';
  durationSec: number;
  rounds?: number;
}

export type StrengthItem = SetItem | TimedItem;

/** Unrolls strength blocks into the order the athlete works through them. */
export function expandStrength(blocks: Block[]): StrengthItem[] {
  const items: StrengthItem[] = [];
  blocks.forEach((b, blockIndex) => {
    if (b.type !== 'strength') return;
    if (b.format === 'amrap' || b.format === 'emom' || b.format === 'fortime') {
      items.push({
        kind: 'timed',
        blockIndex,
        format: b.format,
        durationSec: b.durationSec ?? 600,
        rounds: b.rounds,
      });
      return;
    }
    if (b.format === 'straight') {
      b.exercises.forEach((ex, exerciseIndex) => {
        ex.sets.forEach((spec, setIndex) => {
          items.push({
            kind: 'set',
            blockIndex,
            exerciseIndex,
            setIndex,
            spec,
            restAfterSec: ex.restSec ?? 60,
          });
        });
      });
      return;
    }
    // superset / circuit: go round the exercises, one set each, `rounds` times.
    const rounds = b.rounds ?? Math.max(1, ...b.exercises.map((e) => e.sets.length));
    for (let r = 0; r < rounds; r++) {
      b.exercises.forEach((ex, exerciseIndex) => {
        const last = exerciseIndex === b.exercises.length - 1;
        const spec = ex.sets[Math.min(r, ex.sets.length - 1)] ?? {};
        const between = b.format === 'circuit' ? ex.restSec ?? 0 : 0;
        items.push({
          kind: 'set',
          blockIndex,
          exerciseIndex,
          setIndex: r,
          round: r + 1,
          rounds,
          spec,
          restAfterSec: last ? b.restAfterRoundSec ?? ex.restSec ?? 90 : between,
        });
      });
    }
  });
  return items;
}

/** Total kilos lifted: sum of reps × weight over the sets that were done. */
export function volumeKg(sets: { reps?: number | null; weightKg?: number | null; done: boolean }[]): number {
  return Math.round(sets.reduce((sum, s) => sum + (s.done ? (s.reps ?? 0) * (s.weightKg ?? 0) : 0), 0));
}

export function strengthBlocks(blocks: Block[]): { block: StrengthBlock; index: number }[] {
  return blocks.flatMap((b, index) => (b.type === 'strength' ? [{ block: b, index }] : []));
}

/** "8", "8–10", "40 s" for a set spec. */
export function describeSet(spec: SetSpec, locale: 'he' | 'en'): string {
  const reps = spec.seconds
    ? `${spec.seconds} ${locale === 'he' ? "שנ'" : 's'}`
    : spec.repsMax && spec.reps
      ? `${spec.reps}–${spec.repsMax}`
      : `${spec.reps ?? '-'}`;
  const load = spec.weightKg
    ? ` × ${spec.weightKg} ${locale === 'he' ? 'ק"ג' : 'kg'}`
    : spec.percent1RM
      ? ` × ${spec.percent1RM}% 1RM`
      : spec.bodyweight
        ? locale === 'he'
          ? ' × משקל גוף'
          : ' × bodyweight'
        : '';
  return `${reps}${load}`;
}

/** Rough length of the strength part in seconds: ~40 s per set plus the planned rests. */
export function estimateStrengthSeconds(blocks: Block[]): number {
  return expandStrength(blocks).reduce(
    (sum, it) => sum + (it.kind === 'timed' ? it.durationSec : (it.spec.seconds ?? 40) + it.restAfterSec),
    0,
  );
}
