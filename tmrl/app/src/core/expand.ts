import { formatDistance, formatPace, formatShortTime } from './format';
import { describeEffort } from './rpe';
import type {
  AthleteZones,
  Block,
  Duration,
  Locale,
  PaceRange,
  RunNode,
  RunStep,
  StepKind,
  Target,
  Zone,
} from './types';

/** One step exactly as the athlete runs it, after repeats and progressions are unrolled. */
export interface FlatStep {
  index: number;
  kind: StepKind;
  duration: Duration;
  /** Pace window in sec/km, when the target is a zone the athlete has paces for, or a pace. */
  pace?: PaceRange;
  zone?: Zone;
  rpe?: { min: number; max: number };
  note?: string;
  /** Position inside the innermost repeat: 3 of 6. */
  rep?: { n: number; of: number };
  /** Which top-level block this step came from. */
  blockIndex: number;
}

export const STEP_NAMES: Record<Locale, Record<StepKind, string>> = {
  en: {
    warmup: 'Warm up',
    interval: 'Interval',
    recovery: 'Recovery',
    rest: 'Rest',
    cooldown: 'Cool down',
  },
  he: {
    warmup: 'חימום',
    interval: 'אינטרוול',
    recovery: 'שחרור',
    rest: 'מנוחה',
    cooldown: 'קול דאון',
  },
};

const DEFAULT_TOLERANCE = 5;

function resolveTarget(target: Target, zones: AthleteZones | null): Pick<FlatStep, 'pace' | 'zone' | 'rpe'> {
  switch (target.kind) {
    case 'zone':
      return { zone: target.zone, pace: zones?.[target.zone] };
    case 'pace':
      return { pace: { fast: target.fast, slow: target.slow } };
    case 'rpe':
      return { rpe: { min: target.min, max: target.max } };
    default:
      return {};
  }
}

/** Splits a progression into its segments, as plain steps. */
export function progressionSteps(
  block: Extract<RunNode, { type: 'progression' }>,
): RunStep[] {
  const count = Math.max(1, Math.ceil(block.totalMeters / block.segmentMeters));
  const steps: RunStep[] = [];
  for (let i = 0; i < count; i++) {
    const meters = Math.min(block.segmentMeters, block.totalMeters - i * block.segmentMeters);
    let target: Target = { kind: 'none' };
    let effort: { min: number; max: number } | undefined;
    if (block.mode === 'pace' && block.startPace) {
      const center = block.startPace - i * (block.stepSec ?? 0);
      const tol = block.toleranceSec ?? DEFAULT_TOLERANCE;
      target = { kind: 'pace', fast: center - tol, slow: center + tol };
    } else if (block.mode === 'zone' && block.fromZone && block.toZone) {
      const span = block.toZone - block.fromZone;
      const z = count === 1 ? block.fromZone : block.fromZone + Math.round((i * span) / (count - 1));
      target = { kind: 'zone', zone: z as Zone };
      effort = ZONE_EFFORT[z as Zone];
    }
    steps.push({
      type: 'step',
      id: `${block.id}-${i}`,
      kind: 'interval',
      duration: { kind: 'distance', meters },
      target,
      ...(effort ? { effort } : {}),
    });
  }
  return steps;
}

/** Usual effort for each zone, used for the segments of a progression by zones. */
const ZONE_EFFORT: Record<Zone, { min: number; max: number }> = {
  1: { min: 2, max: 3 },
  2: { min: 3, max: 4 },
  3: { min: 5, max: 6 },
  4: { min: 7, max: 8 },
  5: { min: 9, max: 9 },
};

/** Unrolls run blocks into the exact list of steps the player walks through. */
export function expandRun(blocks: Block[], zones: AthleteZones | null): FlatStep[] {
  const out: FlatStep[] = [];
  const walk = (node: RunNode, blockIndex: number, rep?: FlatStep['rep']) => {
    if (node.type === 'step') {
      out.push({
        index: out.length,
        kind: node.kind,
        duration: node.duration,
        note: node.note,
        rep,
        blockIndex,
        ...(node.effort ? { rpe: node.effort } : {}),
        ...resolveTarget(node.target, zones),
      });
    } else if (node.type === 'repeat') {
      for (let n = 1; n <= node.times; n++) {
        for (const child of node.children) walk(child, blockIndex, { n, of: node.times });
      }
    } else {
      const segs = progressionSteps(node);
      segs.forEach((s, i) => walk(s, blockIndex, { n: i + 1, of: segs.length }));
    }
  };
  blocks.forEach((b, i) => {
    if (b.type !== 'strength') walk(b, i);
  });
  return out;
}

/** Pace used to estimate a step: middle of its window, or a gentle 6:00/km. */
export function estimatePace(step: FlatStep, easyPace = 360): number {
  if (step.pace) return (step.pace.fast + step.pace.slow) / 2;
  if (step.kind === 'rest') return Infinity;
  return easyPace;
}

/** Planned distance (m) and time (s) for a list of steps. Open steps count as zero. */
export function estimateTotals(steps: FlatStep[], easyPace = 360): { meters: number; seconds: number } {
  let meters = 0;
  let seconds = 0;
  for (const s of steps) {
    const pace = estimatePace(s, easyPace);
    if (s.duration.kind === 'distance') {
      meters += s.duration.meters;
      seconds += isFinite(pace) ? (s.duration.meters / 1000) * pace : 0;
    } else if (s.duration.kind === 'time') {
      seconds += s.duration.seconds;
      meters += isFinite(pace) ? (s.duration.seconds / pace) * 1000 : 0;
    }
  }
  return { meters: Math.round(meters), seconds: Math.round(seconds) };
}

// ------------------------------------------------------------- descriptions

export function describeDuration(d: Duration, locale: Locale): string {
  if (d.kind === 'distance') return formatDistance(d.meters, locale);
  if (d.kind === 'time') return formatShortTime(d.seconds, locale);
  return locale === 'he' ? 'עד לחיצה' : 'until Lap';
}

export function describeTarget(t: Target, locale: Locale, zones?: AthleteZones | null): string {
  switch (t.kind) {
    case 'zone': {
      const p = zones?.[t.zone];
      return p ? `Z${t.zone} (${formatPace(p.fast)}–${formatPace(p.slow)})` : `Z${t.zone}`;
    }
    case 'pace':
      return `${formatPace(t.fast)}–${formatPace(t.slow)}`;
    case 'rpe':
      return `RPE ${t.min}–${t.max}`;
    default:
      return '';
  }
}

function describeNode(node: RunNode, locale: Locale, zones?: AthleteZones | null): string {
  if (node.type === 'step') {
    const target = [describeTarget(node.target, locale, zones), node.effort ? describeEffort(node.effort, locale, false) : '']
      .filter(Boolean)
      .join(' ');
    const name = node.kind === 'interval' ? '' : `${STEP_NAMES[locale][node.kind]} `;
    return `${name}${describeDuration(node.duration, locale)}${target ? ` ${target}` : ''}`.trim();
  }
  if (node.type === 'repeat') {
    const inner = node.children.map((c) => describeNode(c, locale, zones)).join(' + ');
    return `${node.times}×(${inner})`;
  }
  const total = formatDistance(node.totalMeters, locale);
  const seg = formatDistance(node.segmentMeters, locale);
  if (node.mode === 'zone') {
    return locale === 'he'
      ? `${total} מתגברת, כל ${seg} מהר יותר (Z${node.fromZone}→Z${node.toZone})`
      : `${total} progression, faster every ${seg} (Z${node.fromZone}→Z${node.toZone})`;
  }
  const step = node.stepSec ?? 0;
  return locale === 'he'
    ? `${total} מתגברת, מ-${formatPace(node.startPace)} ו-${step} שנ' מהר יותר כל ${seg}`
    : `${total} progression from ${formatPace(node.startPace)}, ${step}s faster every ${seg}`;
}

/** One line per top-level run block, e.g. "Warm up 2 km Z2", "6×(400 m Z5 + Recovery 200 m Z1)". */
export function describeRunBlocks(blocks: Block[], locale: Locale, zones?: AthleteZones | null): string[] {
  return blocks.filter((b): b is RunNode => b.type !== 'strength').map((b) => describeNode(b, locale, zones));
}
