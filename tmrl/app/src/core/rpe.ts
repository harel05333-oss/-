import type { Locale } from './types';

/** The 1-10 effort scale, in the words the athlete sees. Index = RPE. */
export const RPE_LABELS: Record<Locale, string[]> = {
  he: ['', 'מנוחה כמעט', 'קל מאוד', 'קל', 'נוח', 'בינוני', 'קצת קשה', 'קשה', 'קשה מאוד', 'כמעט מקסימום', 'מקסימום'],
  en: ['', 'Barely moving', 'Very easy', 'Easy', 'Comfortable', 'Moderate', 'Somewhat hard', 'Hard', 'Very hard', 'Near max', 'Max effort'],
};

export type Effort = { min: number; max: number };

/** "RPE 7–8 · Hard–Very hard", "RPE 3 · Easy". */
export function describeEffort(e: Effort, locale: Locale, withWords = true): string {
  const nums = e.min === e.max ? `${e.min}` : `${e.min}–${e.max}`;
  if (!withWords) return `RPE ${nums}`;
  const L = RPE_LABELS[locale];
  const words = e.min === e.max ? L[e.min] : `${L[e.min]}–${L[e.max]}`;
  return `RPE ${nums} · ${words}`;
}

/** Green for easy, orange for hard, red for all-out. */
export function effortColor(n: number): string {
  return n <= 4 ? '#22c55e' : n <= 6 ? '#eab308' : n <= 8 ? '#f97316' : '#ef4444';
}
