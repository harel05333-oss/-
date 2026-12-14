// Row types and the queries the screens share.
import type { StepResult, TrackPoint } from '../core/engine';
import type { FlatStep } from '../core/expand';
import type { AthleteZones, Block, Exercise, Sport, WorkoutCategory, Zone } from '../core/types';
import { supabase } from './supabase';

export interface Profile {
  id: string;
  role: 'coach' | 'athlete';
  full_name: string;
  locale: 'he' | 'en';
  coach_id: string | null;
  push_token: string | null;
  notify_on_complete: boolean;
  can_move_workouts: boolean;
}

export type Status = 'planned' | 'completed' | 'partial' | 'missed';

export interface PlannedWorkout {
  id: string;
  athlete_id: string;
  day: string;
  position: number;
  template_id: string | null;
  title: string;
  sport: Sport;
  category: WorkoutCategory;
  description: string | null;
  coach_note: string | null;
  blocks: Block[];
  target_rpe: string | null;
  est_meters: number | null;
  est_seconds: number | null;
  status: Status;
  moved_from: string | null;
}

export interface Template {
  id: string;
  coach_id: string;
  title: string;
  sport: Sport;
  category: WorkoutCategory;
  description: string | null;
  blocks: Block[];
  target_rpe: string | null;
  est_meters: number | null;
  est_seconds: number | null;
  updated_at: string;
}

export interface Completed {
  id: string;
  planned_id: string | null;
  athlete_id: string;
  title: string;
  sport: Sport;
  started_at: string;
  ended_at: string;
  treadmill: boolean;
  distance_m: number | null;
  moving_s: number | null;
  elev_gain_m: number | null;
  elev_loss_m: number | null;
  avg_pace: number | null;
  step_results: StepResult[];
  steps_snapshot: FlatStep[];
  timed_results: { blockIndex: number; rounds?: number; reps?: number; seconds?: number }[];
  volume_kg: number | null;
  rpe: number | null;
  feeling: number | null;
  note: string | null;
  pain: boolean;
  strava_status: 'pending' | 'uploading' | 'done' | 'error' | 'skipped';
  strava_activity_id: number | null;
  strava_error: string | null;
}

export interface SetLog {
  id: string;
  completed_id: string;
  exercise_id: string;
  block_index: number;
  exercise_index: number;
  set_index: number;
  planned: Record<string, unknown>;
  reps: number | null;
  weight_kg: number | null;
  seconds: number | null;
  done: boolean;
}

export interface Comment {
  id: string;
  athlete_id: string;
  planned_id: string | null;
  author_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export interface DashboardRow {
  athlete_id: string;
  full_name: string;
  planned_count: number;
  done_count: number;
  missed_count: number;
  planned_meters: number;
  done_meters: number;
  strength_done: number;
  done_4w: number;
  planned_4w: number;
  last_title: string | null;
  last_at: string | null;
  last_rpe: number | null;
  unread: number;
  pain_flag: boolean;
  next_week_published: boolean;
}

/** "[3,5)" -> {min:3,max:4}: Postgres int ranges are half-open. */
export function parseRange(r: string | null | undefined): { min: number; max: number } | null {
  const m = r ? /^\[(\d+),(\d+)\)$/.exec(r) : null;
  return m ? { min: Number(m[1]), max: Number(m[2]) - 1 } : null;
}

export function toRange(v: { min: number; max: number } | null | undefined): string | null {
  return v ? `[${v.min},${v.max + 1})` : null;
}

export async function must<T>(q: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return data as T;
}

export async function loadZones(athleteId: string): Promise<{ zones: AthleteZones | null; threshold: number | null }> {
  const { data } = await supabase.from('athlete_zones').select('zones, threshold').eq('athlete_id', athleteId).maybeSingle();
  if (!data) return { zones: null, threshold: null };
  const zones = Object.fromEntries(
    Object.entries(data.zones as Record<string, { fast: number; slow: number }>).map(([k, v]) => [Number(k) as Zone, v]),
  ) as AthleteZones;
  return { zones, threshold: data.threshold };
}

let exerciseCache: Map<string, Exercise> | null = null;

export async function loadExercises(force = false): Promise<Map<string, Exercise>> {
  if (exerciseCache && !force) return exerciseCache;
  const rows = await must(supabase.from('exercises').select('*').order('name_en'));
  exerciseCache = new Map((rows as Exercise[]).map((e) => [e.id, e]));
  return exerciseCache;
}

export function exerciseName(e: Exercise | undefined, locale: 'he' | 'en', fallback = ''): string {
  if (!e) return fallback;
  return locale === 'he' ? e.name_he : e.name_en;
}

export type { TrackPoint };
