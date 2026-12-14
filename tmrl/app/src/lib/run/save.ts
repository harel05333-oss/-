// Saves finished workouts. Saving happens the moment the workout ends, so
// nothing is lost if the athlete closes the app on the finish screen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RunEngine, StepResult, TrackPoint } from '../../core/engine';
import type { FlatStep } from '../../core/expand';
import { runDescription, strengthDescription, type LoggedSet } from '../../core/export';
import { strengthBlocks, volumeKg } from '../../core/strength';
import type { Exercise, Locale } from '../../core/types';
import type { PlannedWorkout } from '../db';
import { callFunction, supabase } from '../supabase';

const DRAFT_KEY = 'tmrl.run-draft';

export interface RunDraft {
  plannedId: string | null;
  title: string;
  startedAt: number;
  savedAt: number;
  treadmill: boolean;
  steps: FlatStep[];
  results: StepResult[];
  track: TrackPoint[];
  distance: number;
  movingSec: number;
  gain: number;
  loss: number;
}

/** Called every few seconds during a run, so a crash or a dead battery keeps the run. */
export async function storeDraft(d: RunDraft) {
  await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(d));
}

export async function readDraft(): Promise<RunDraft | null> {
  const raw = await AsyncStorage.getItem(DRAFT_KEY);
  return raw ? (JSON.parse(raw) as RunDraft) : null;
}

export async function clearDraft() {
  await AsyncStorage.removeItem(DRAFT_KEY);
}

export function draftFromEngine(
  e: RunEngine,
  planned: Pick<PlannedWorkout, 'id' | 'title'> | null,
  title: string,
  now = Date.now(),
): RunDraft {
  const s = e.summary(now);
  return {
    plannedId: planned?.id ?? null,
    title,
    startedAt: s.startedAt ?? now,
    savedAt: now,
    treadmill: e.treadmill,
    steps: e.steps,
    results: [...e.results],
    track: [...e.track],
    distance: s.distance,
    movingSec: s.movingSec,
    gain: s.gain,
    loss: s.loss,
  };
}

/** Writes the run to the database and the GPX file to storage. Returns the new id. */
export async function saveRun(d: RunDraft, userId: string, locale: Locale, opts: { distanceOverride?: number; coachNote?: string } = {}) {
  const distance = opts.distanceOverride ?? d.distance;
  const pace = distance >= 100 ? Math.round(d.movingSec / (distance / 1000)) : null;
  const { data, error } = await supabase
    .from('completed_workouts')
    .insert({
      planned_id: d.plannedId,
      athlete_id: userId,
      title: d.title,
      sport: 'run',
      started_at: new Date(d.startedAt).toISOString(),
      ended_at: new Date(d.savedAt).toISOString(),
      treadmill: d.treadmill,
      distance_m: Math.round(distance),
      moving_s: Math.round(d.movingSec),
      elev_gain_m: d.treadmill ? null : d.gain,
      elev_loss_m: d.treadmill ? null : d.loss,
      avg_pace: pace,
      step_results: d.results,
      steps_snapshot: d.steps,
      strava_description: runDescription(d.steps, d.results, locale, opts.coachNote),
    })
    .select('id')
    .single();
  if (error) throw error;
  const id = data.id as string;

  if (!d.treadmill && d.track.length > 1) {
    const { error: e2 } = await supabase.from('workout_tracks').insert({ completed_id: id, points: d.track });
    if (e2) throw e2;
  }
  await clearDraft();
  return id;
}

export interface StrengthResult {
  planned: PlannedWorkout;
  startedAt: number;
  endedAt: number;
  sets: (LoggedSet & { exerciseId: string; planned: Record<string, unknown> })[];
  timed: { blockIndex: number; rounds?: number; reps?: number; seconds?: number }[];
}

export async function saveStrength(r: StrengthResult, userId: string, locale: Locale, exercises: Map<string, Exercise>) {
  const blocks = strengthBlocks(r.planned.blocks);
  const description = strengthDescription(
    blocks.map((b) => b.block),
    r.sets,
    exercises,
    locale,
    blocks.map((b) => b.index),
  );
  const { data, error } = await supabase
    .from('completed_workouts')
    .insert({
      planned_id: r.planned.id,
      athlete_id: userId,
      title: r.planned.title,
      sport: r.planned.sport === 'mixed' ? 'mixed' : 'strength',
      started_at: new Date(r.startedAt).toISOString(),
      ended_at: new Date(r.endedAt).toISOString(),
      moving_s: Math.round((r.endedAt - r.startedAt) / 1000),
      volume_kg: volumeKg(r.sets),
      timed_results: r.timed,
      strava_description: description,
    })
    .select('id')
    .single();
  if (error) throw error;
  const id = data.id as string;
  if (r.sets.length) {
    const { error: e2 } = await supabase.from('set_logs').insert(
      r.sets.map((s) => ({
        completed_id: id,
        exercise_id: s.exerciseId,
        block_index: s.blockIndex,
        exercise_index: s.exerciseIndex,
        set_index: s.setIndex,
        planned: s.planned,
        reps: s.reps ?? null,
        weight_kg: s.weightKg ?? null,
        seconds: s.seconds ?? null,
        done: s.done,
      })),
    );
    if (e2) throw e2;
  }
  return id;
}

/** Sends a saved workout to the coach and to Strava. Retried later if the phone is offline. */
export async function sendCompleted(completedId: string) {
  return callFunction<{ strava: string }>('workout-complete', { completed_id: completedId });
}
