// TMRL workout model. Everything the coach builds and the athlete runs is
// described by these types, stored as JSON in the database (`blocks` column).

export type Locale = 'he' | 'en';

export type Zone = 1 | 2 | 3 | 4 | 5;

/** Pace range in seconds per kilometre. `fast` is the lower number. */
export interface PaceRange {
  fast: number;
  slow: number;
}

/** The coach fills one pace range per zone for every athlete. */
export type AthleteZones = Record<Zone, PaceRange>;

// ------------------------------------------------------------------ running

export type Duration =
  | { kind: 'distance'; meters: number }
  | { kind: 'time'; seconds: number }
  | { kind: 'open' }; // until the athlete presses Lap

export type Target =
  | { kind: 'none' }
  | { kind: 'zone'; zone: Zone }
  | { kind: 'pace'; fast: number; slow: number }
  | { kind: 'rpe'; min: number; max: number };

export type StepKind = 'warmup' | 'interval' | 'recovery' | 'rest' | 'cooldown';

export interface RunStep {
  type: 'step';
  id: string;
  kind: StepKind;
  duration: Duration;
  target: Target;
  /** Expected effort (RPE 1-10), shown and spoken alongside a zone or pace. */
  effort?: { min: number; max: number };
  note?: string;
}

export interface RepeatBlock {
  type: 'repeat';
  id: string;
  times: number;
  children: RunNode[];
}

/**
 * A progressive run: `totalMeters` split into segments of `segmentMeters`,
 * each one faster than the one before.
 *  - mode 'pace': start at `startPace` sec/km, `stepSec` faster every segment.
 *  - mode 'zone': spread evenly from `fromZone` to `toZone`.
 */
export interface ProgressionBlock {
  type: 'progression';
  id: string;
  totalMeters: number;
  segmentMeters: number;
  mode: 'pace' | 'zone';
  startPace?: number;
  stepSec?: number;
  /** Width of the pace window around each segment's pace, in seconds. */
  toleranceSec?: number;
  fromZone?: Zone;
  toZone?: Zone;
}

export type RunNode = RunStep | RepeatBlock | ProgressionBlock;

// ----------------------------------------------------------------- strength

export interface SetSpec {
  reps?: number;
  repsMax?: number;
  seconds?: number;
  weightKg?: number;
  bodyweight?: boolean;
  percent1RM?: number;
}

export interface StrengthExercise {
  exerciseId: string;
  sets: SetSpec[];
  restSec?: number;
  rir?: number;
  rpe?: number;
  tempo?: string;
  note?: string;
}

export type StrengthFormat = 'straight' | 'superset' | 'circuit' | 'amrap' | 'emom' | 'fortime';

export interface StrengthBlock {
  type: 'strength';
  id: string;
  format: StrengthFormat;
  /** Rounds for superset / circuit / fortime. */
  rounds?: number;
  /** AMRAP and EMOM length; For Time cap. */
  durationSec?: number;
  restAfterRoundSec?: number;
  exercises: StrengthExercise[];
  note?: string;
}

export type Block = RunNode | StrengthBlock;

export type Sport = 'run' | 'strength' | 'mixed';

export type WorkoutCategory =
  | 'intervals'
  | 'fartlek'
  | 'tempo'
  | 'progression'
  | 'long'
  | 'easy'
  | 'hills'
  | 'strength'
  | 'mixed';

export interface Workout {
  title: string;
  sport: Sport;
  category: WorkoutCategory;
  description?: string;
  blocks: Block[];
  /** Effort range the coach expects, shown on the finish screen. */
  targetRpe?: { min: number; max: number };
}

export interface Exercise {
  id: string;
  /** null = the shared starter library. */
  coach_id?: string | null;
  /** The matching exercise in the MuscleWiki video library, if linked. */
  musclewiki_id?: number | null;
  musclewiki_name?: string | null;
  name_he: string;
  name_en: string;
  categories: string[];
  muscles: string[];
  equipment: string | null;
  video_url: string | null;
  image_url: string | null;
  tips_he: string[];
  tips_en: string[];
}
