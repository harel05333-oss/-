import type { Exercise, WorkoutCategory } from '../core/types';

export const CATEGORY_NAMES: Record<string, { he: string; en: string }> = {
  strength_legs: { he: 'כוח – רגליים', en: 'Strength – legs' },
  strength_upper: { he: 'כוח – פלג גוף עליון', en: 'Strength – upper body' },
  plyometric: { he: 'פליאומטרי', en: 'Plyometric' },
  core: { he: 'ליבה', en: 'Core' },
  prehab: { he: 'מניעת פציעות', en: 'Injury prevention' },
  drills: { he: 'תרגילי ריצה', en: 'Running drills' },
  mobility: { he: 'מוביליטי', en: 'Mobility' },
  hybrid: { he: 'היברידי', en: 'Hybrid' },
};

export const EXERCISE_CATEGORIES = Object.keys(CATEGORY_NAMES);

export const WORKOUT_CATEGORIES: Record<WorkoutCategory, { he: string; en: string }> = {
  intervals: { he: 'אינטרוולים', en: 'Intervals' },
  fartlek: { he: 'פארטלק', en: 'Fartlek' },
  tempo: { he: 'טמפו', en: 'Tempo' },
  progression: { he: 'מתגברת', en: 'Progression' },
  long: { he: 'ארוכה', en: 'Long run' },
  easy: { he: 'קלה', en: 'Easy' },
  hills: { he: 'גבעות', en: 'Hills' },
  strength: { he: 'כוח', en: 'Strength' },
  mixed: { he: 'משולב', en: 'Mixed' },
};

/** Filters exercises by category and by a search over both names. */
export function filterExercises(all: Exercise[], category: string, query: string): Exercise[] {
  const q = query.trim().toLowerCase();
  return all.filter(
    (e) =>
      (category === 'all' || e.categories.includes(category)) &&
      (!q || e.name_he.toLowerCase().includes(q) || e.name_en.toLowerCase().includes(q)),
  );
}
