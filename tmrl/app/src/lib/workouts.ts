// Saving workouts: templates and planned days share the same fields.
import { estimateTotals, expandRun } from '../core/expand';
import { estimateStrengthSeconds } from '../core/strength';
import type { AthleteZones, Workout } from '../core/types';
import { toRange } from './db';

/** The columns a template or a planned workout stores for a Workout. */
export function workoutRow(w: Workout, zones: AthleteZones | null) {
  const run = estimateTotals(expandRun(w.blocks, zones));
  const seconds = run.seconds + estimateStrengthSeconds(w.blocks);
  return {
    title: w.title.trim(),
    sport: w.sport,
    category: w.category,
    description: w.description?.trim() || null,
    blocks: w.blocks,
    target_rpe: toRange(w.targetRpe),
    est_meters: run.meters || null,
    est_seconds: seconds || null,
  };
}

/** Sport follows the blocks: only strength, only running, or both. */
export function sportOf(w: Pick<Workout, 'blocks'>): Workout['sport'] {
  const s = w.blocks.some((b) => b.type === 'strength');
  const r = w.blocks.some((b) => b.type !== 'strength');
  return s && r ? 'mixed' : s ? 'strength' : 'run';
}
