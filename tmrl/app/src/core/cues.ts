import type { EngineEvent } from './engine';
import { STEP_NAMES, type FlatStep } from './expand';
import type { Locale } from './types';

/** How the phone should buzz for an event. The screen maps these to real haptics. */
export type Buzz = 'long' | 'double' | 'triple' | 'tick' | 'warning';

export interface Cue {
  text: string;
  buzz: Buzz | null;
}

function spokenPace(sec: number, locale: Locale): string {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (locale === 'he') return r === 0 ? `${m} דקות` : `${m} ו-${r}`;
  return r === 0 ? `${m} minutes` : `${m} ${String(r).padStart(2, '0')}`;
}

function spokenDistance(m: number, locale: Locale): string {
  if (m >= 1000) {
    const km = Math.round(m / 100) / 10;
    return locale === 'he' ? `${km} קילומטר` : `${km} kilometers`;
  }
  return locale === 'he' ? `${Math.round(m)} מטר` : `${Math.round(m)} meters`;
}

function spokenTime(sec: number, locale: Locale): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (locale === 'he') {
    if (m && s) return `${m} דקות ו-${s} שניות`;
    return m ? `${m} דקות` : `${s} שניות`;
  }
  if (m && s) return `${m} minutes ${s} seconds`;
  return m ? `${m} minutes` : `${s} seconds`;
}

/** "400 meters at 4 05 to 4 15" — what the athlete has to do in this step. */
export function spokenStep(step: FlatStep, locale: Locale): string {
  const parts: string[] = [];
  const d = step.duration;
  if (d.kind === 'distance') parts.push(spokenDistance(d.meters, locale));
  else if (d.kind === 'time') parts.push(spokenTime(d.seconds, locale));
  else parts.push(locale === 'he' ? 'עד שתלחץ על הקפה' : 'until you press lap');
  if (step.pace) {
    parts.push(
      locale === 'he'
        ? `בקצב ${spokenPace(step.pace.fast, locale)} עד ${spokenPace(step.pace.slow, locale)}`
        : `at ${spokenPace(step.pace.fast, locale)} to ${spokenPace(step.pace.slow, locale)}`,
    );
  } else if (step.rpe) {
    parts.push(locale === 'he' ? `במאמץ ${step.rpe.min} עד ${step.rpe.max}` : `at effort ${step.rpe.min} to ${step.rpe.max}`);
  } else if (step.kind === 'recovery' || step.kind === 'cooldown' || step.kind === 'warmup') {
    parts.push(locale === 'he' ? 'קל' : 'easy');
  }
  return parts.join(' ');
}

function stepTitle(step: FlatStep, locale: Locale): string {
  const name = STEP_NAMES[locale][step.kind];
  if (step.rep && step.kind === 'interval') {
    return locale === 'he' ? `${name} ${step.rep.n} מתוך ${step.rep.of}` : `${name} ${step.rep.n} of ${step.rep.of}`;
  }
  return name;
}

/** Turns an engine event into what the phone says and how it vibrates. */
export function cueFor(event: EngineEvent, locale: Locale): Cue | null {
  const he = locale === 'he';
  switch (event.type) {
    case 'stepStart': {
      const done = event.previous
        ? he
          ? `${STEP_NAMES.he[event.previous.kind]} הסתיים. `
          : `${STEP_NAMES.en[event.previous.kind]} completed. `
        : '';
      const title = stepTitle(event.step, locale);
      const started = he ? `${title} מתחיל.` : `${title} started.`;
      const note = event.step.note ? ` ${event.step.note}.` : '';
      const buzz: Buzz = event.step.kind === 'interval' ? 'long' : 'double';
      return { text: `${done}${started} ${spokenStep(event.step, locale)}.${note}`, buzz };
    }
    case 'countdown':
      return { text: String(event.seconds), buzz: 'tick' };
    case 'almost':
      return { text: he ? `עוד ${event.meters} מטר` : `${event.meters} meters to go`, buzz: 'tick' };
    case 'pace':
      return {
        text:
          event.status === 'fast'
            ? he
              ? `מהר מדי. קצב ${spokenPace(event.pace, locale)}`
              : `Too fast. Pace ${spokenPace(event.pace, locale)}`
            : he
              ? `איטי מדי. קצב ${spokenPace(event.pace, locale)}`
              : `Too slow. Pace ${spokenPace(event.pace, locale)}`,
        buzz: 'warning',
      };
    case 'km':
      return {
        text: he
          ? `קילומטר ${event.km}. קצב ${spokenPace(event.pace, locale)}`
          : `Kilometer ${event.km}. Pace ${spokenPace(event.pace, locale)}`,
        buzz: null,
      };
    case 'finished':
      return { text: he ? 'האימון הושלם. כל הכבוד!' : 'Workout completed. Great job!', buzz: 'triple' };
  }
}
