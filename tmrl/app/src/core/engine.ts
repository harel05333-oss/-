import type { FlatStep } from './expand';
import { estimatePace } from './expand';

/** One GPS fix. `t` is milliseconds since epoch. */
export interface GpsSample {
  t: number;
  lat: number;
  lon: number;
  alt?: number | null;
  accuracy?: number | null;
}

export type EngineEvent =
  | { type: 'stepStart'; step: FlatStep; next?: FlatStep; previous?: FlatStep }
  | { type: 'countdown'; seconds: number }
  | { type: 'almost'; meters: number }
  | { type: 'pace'; status: 'fast' | 'slow'; pace: number }
  | { type: 'km'; km: number; splitSec: number; pace: number }
  | { type: 'finished' };

export interface StepResult {
  index: number;
  /** Seconds of moving time from workout start when the step began / ended. */
  start: number;
  end: number;
  distance: number;
  seconds: number;
  gain: number;
  loss: number;
  /** Average pace in sec/km, null when the step covered no distance. */
  pace: number | null;
  /** True when the athlete pressed Lap / Finish before the step's target. */
  cutShort: boolean;
}

/** A track point every 2 s: [seconds since start, lat, lon, altitude, distance]. */
export type TrackPoint = [number, number, number, number | null, number];

export interface EngineOptions {
  treadmill?: boolean;
  /** Seconds the pace must stay outside the window before an alert. */
  paceAlertSec?: number;
  /** Pace used to turn treadmill distance steps into time when a step has no pace. */
  easyPace?: number;
}

const MAX_ACCURACY_M = 30;
const MAX_SPEED_MS = 12;
const ELEV_THRESHOLD_M = 3;
const PACE_WINDOW_MS = 10_000;
const ALERT_GRACE_SEC = 30;

const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371008.8;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Walks an athlete through a list of steps using GPS samples and a clock.
 * Pure logic: no timers, no sensors. The screen feeds it samples and ticks,
 * and turns the returned events into speech and vibration.
 */
export class RunEngine {
  readonly steps: FlatStep[];
  readonly treadmill: boolean;
  private readonly alertSec: number;

  private startedAt: number | null = null;
  private runningSince: number | null = null;
  private activeBefore = 0;
  private finishedFlag = false;

  stepIndex = 0;
  private stepStartSec = 0;
  private stepStartDist = 0;
  private stepGain = 0;
  private stepLoss = 0;
  private almostSent = false;
  private lastCountdown = Infinity;

  distance = 0;
  gain = 0;
  loss = 0;
  private last: GpsSample | null = null;
  private altRef: number | null = null;
  private recent: { t: number; d: number }[] = [];
  private nextKm = 1;
  private lastKmSec = 0;

  private offSince: number | null = null;
  private offStatus: 'fast' | 'slow' | null = null;
  private alertedAt = -Infinity;

  readonly results: StepResult[] = [];
  readonly track: TrackPoint[] = [];
  private lastTrackSec = -Infinity;

  constructor(steps: FlatStep[], opts: EngineOptions = {}) {
    this.treadmill = !!opts.treadmill;
    this.alertSec = opts.paceAlertSec ?? 20;
    // On a treadmill there is no GPS: distance steps run on time at the target pace.
    this.steps = this.treadmill
      ? steps.map((s) =>
          s.duration.kind === 'distance'
            ? {
                ...s,
                duration: {
                  kind: 'time',
                  seconds: Math.round((s.duration.meters / 1000) * finiteOr(estimatePace(s, opts.easyPace), 360)),
                },
              }
            : s,
        )
      : steps;
  }

  get started() {
    return this.startedAt !== null;
  }
  get running() {
    return this.runningSince !== null;
  }
  get finished() {
    return this.finishedFlag;
  }
  get current(): FlatStep | undefined {
    return this.steps[this.stepIndex];
  }

  /** Moving seconds since the start, at clock time `t`. */
  activeSec(t: number): number {
    const ms = this.activeBefore + (this.runningSince !== null ? t - this.runningSince : 0);
    return ms / 1000;
  }

  stepElapsed(t: number): number {
    return this.activeSec(t) - this.stepStartSec;
  }

  stepDistance(): number {
    return this.distance - this.stepStartDist;
  }

  /** What is left of the current step: metres or seconds, null for open steps. */
  remaining(t: number): { meters?: number; seconds?: number } | null {
    const s = this.current;
    if (!s) return null;
    if (s.duration.kind === 'distance') return { meters: Math.max(0, s.duration.meters - this.stepDistance()) };
    if (s.duration.kind === 'time') return { seconds: Math.max(0, s.duration.seconds - this.stepElapsed(t)) };
    return null;
  }

  /** Pace over the last ~10 seconds, in sec/km. */
  currentPace(): number | null {
    if (this.recent.length < 2) return null;
    const a = this.recent[0];
    const b = this.recent[this.recent.length - 1];
    const d = b.d - a.d;
    const dt = (b.t - a.t) / 1000;
    if (d < 5 || dt <= 0) return null;
    return dt / (d / 1000);
  }

  stepAveragePace(t: number): number | null {
    const d = this.stepDistance();
    return d >= 20 ? this.stepElapsed(t) / (d / 1000) : null;
  }

  start(t: number): EngineEvent[] {
    if (this.startedAt !== null) return [];
    this.startedAt = t;
    this.runningSince = t;
    if (!this.steps.length) return this.finish(t);
    return [this.stepStartEvent()];
  }

  pause(t: number) {
    if (this.runningSince === null || this.finishedFlag) return;
    this.activeBefore += t - this.runningSince;
    this.runningSince = null;
    this.last = null; // no distance across a pause
    this.recent = [];
    this.offSince = null;
  }

  resume(t: number) {
    if (this.runningSince !== null || this.finishedFlag || this.startedAt === null) return;
    this.runningSince = t;
  }

  /** The athlete pressed Lap: end the current step now. */
  lap(t: number): EngineEvent[] {
    if (!this.running || this.finishedFlag) return [];
    const s = this.current;
    const cut = !!s && s.duration.kind !== 'open';
    return this.advance(t, cut);
  }

  finish(t: number): EngineEvent[] {
    if (this.finishedFlag) return [];
    if (this.current && this.startedAt !== null) this.closeStep(t, this.current.duration.kind !== 'open');
    if (this.runningSince !== null) {
      this.activeBefore += t - this.runningSince;
      this.runningSince = null;
    }
    this.finishedFlag = true;
    return [{ type: 'finished' }];
  }

  addSample(s: GpsSample): EngineEvent[] {
    if (!this.running || this.finishedFlag || this.treadmill) return [];
    if (s.accuracy != null && s.accuracy > MAX_ACCURACY_M) return [];
    const events: EngineEvent[] = [];
    if (this.last) {
      if (s.t <= this.last.t) return [];
      const d = haversine(this.last, s);
      const dt = (s.t - this.last.t) / 1000;
      if (d / dt > MAX_SPEED_MS) return []; // a GPS jump, not running
      this.distance += d;
    }
    this.last = s;

    if (s.alt != null) {
      if (this.altRef === null) this.altRef = s.alt;
      const diff = s.alt - this.altRef;
      if (diff >= ELEV_THRESHOLD_M) {
        this.gain += diff;
        this.stepGain += diff;
        this.altRef = s.alt;
      } else if (diff <= -ELEV_THRESHOLD_M) {
        this.loss -= diff;
        this.stepLoss -= diff;
        this.altRef = s.alt;
      }
    }

    this.recent.push({ t: s.t, d: this.distance });
    while (this.recent.length > 2 && s.t - this.recent[0].t > PACE_WINDOW_MS) this.recent.shift();

    const sec = this.activeSec(s.t);
    if (sec - this.lastTrackSec >= 2) {
      this.track.push([Math.round(sec), s.lat, s.lon, s.alt ?? null, Math.round(this.distance)]);
      this.lastTrackSec = sec;
    }

    while (this.distance >= this.nextKm * 1000) {
      const split = sec - this.lastKmSec;
      events.push({ type: 'km', km: this.nextKm, splitSec: split, pace: split });
      this.lastKmSec = sec;
      this.nextKm++;
    }

    events.push(...this.check(s.t));
    return events;
  }

  /** Call about once a second: ends time steps, counts down, watches the pace. */
  tick(t: number): EngineEvent[] {
    if (!this.running || this.finishedFlag) return [];
    return this.check(t);
  }

  private check(t: number): EngineEvent[] {
    const s = this.current;
    if (!s) return [];
    const events: EngineEvent[] = [];
    if (s.duration.kind === 'distance') {
      const left = s.duration.meters - this.stepDistance();
      if (left <= 0) return this.advance(t, false);
      if (!this.almostSent && s.duration.meters >= 400 && left <= 100) {
        this.almostSent = true;
        events.push({ type: 'almost', meters: 100 });
      }
    } else if (s.duration.kind === 'time') {
      const left = s.duration.seconds - this.stepElapsed(t);
      if (left <= 0) return this.advance(t, false);
      const whole = Math.ceil(left);
      if (whole <= 3 && whole < this.lastCountdown) {
        this.lastCountdown = whole;
        events.push({ type: 'countdown', seconds: whole });
      }
    }
    const alert = this.checkPace(t, s);
    if (alert) events.push(alert);
    return events;
  }

  private checkPace(t: number, s: FlatStep): EngineEvent | null {
    if (this.treadmill || !s.pace || s.kind === 'rest' || s.kind === 'recovery') return null;
    if (this.stepElapsed(t) < ALERT_GRACE_SEC) return null;
    const pace = this.currentPace();
    if (pace === null) return null;
    const status = pace < s.pace.fast ? 'fast' : pace > s.pace.slow ? 'slow' : null;
    if (status === null || status !== this.offStatus) {
      this.offStatus = status;
      this.offSince = status ? t : null;
      return null;
    }
    const now = this.activeSec(t);
    if (this.offSince !== null && (t - this.offSince) / 1000 >= this.alertSec && now - this.alertedAt >= this.alertSec * 2) {
      this.alertedAt = now;
      this.offSince = t;
      return { type: 'pace', status, pace };
    }
    return null;
  }

  private closeStep(t: number, cutShort: boolean) {
    const s = this.current;
    if (!s) return;
    const end = this.activeSec(t);
    const distance = this.stepDistance();
    const seconds = end - this.stepStartSec;
    this.results.push({
      index: s.index,
      start: round1(this.stepStartSec),
      end: round1(end),
      distance: Math.round(distance),
      seconds: round1(seconds),
      gain: Math.round(this.stepGain),
      loss: Math.round(this.stepLoss),
      pace: distance >= 20 ? Math.round(seconds / (distance / 1000)) : null,
      cutShort,
    });
  }

  private advance(t: number, cutShort: boolean): EngineEvent[] {
    const previous = this.current;
    this.closeStep(t, cutShort);
    this.stepIndex++;
    this.stepStartSec = this.activeSec(t);
    this.stepStartDist = this.distance;
    this.stepGain = 0;
    this.stepLoss = 0;
    this.almostSent = false;
    this.lastCountdown = Infinity;
    this.offSince = null;
    this.offStatus = null;
    if (this.stepIndex >= this.steps.length) {
      this.stepIndex = this.steps.length;
      return this.finish(t);
    }
    return [this.stepStartEvent(previous)];
  }

  private stepStartEvent(previous?: FlatStep): EngineEvent {
    return {
      type: 'stepStart',
      step: this.steps[this.stepIndex],
      next: this.steps[this.stepIndex + 1],
      previous,
    };
  }

  /** Totals for the workout, as of clock time `t` (or the finish). */
  summary(t: number = Date.now()) {
    const seconds = this.activeSec(t);
    return {
      distance: Math.round(this.distance),
      movingSec: Math.round(seconds),
      gain: Math.round(this.gain),
      loss: Math.round(this.loss),
      pace: this.distance >= 100 ? Math.round(seconds / (this.distance / 1000)) : null,
      startedAt: this.startedAt,
    };
  }
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function finiteOr(n: number, fallback: number) {
  return isFinite(n) ? n : fallback;
}
