import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Button, Card, Chip, Field, Loading, Row, Screen, T, styles } from '../../components/ui';
import type { Exercise } from '../../core/types';
import { CATEGORY_NAMES, EXERCISE_CATEGORIES, filterExercises } from '../../lib/categories';
import { exerciseName, loadExercises } from '../../lib/db';
import { useLocale, useTr } from '../../lib/i18n';
import { colors } from '../../lib/theme';

/** The exercise library: shared starters plus the coach's own. */
export default function Exercises() {
  const tr = useTr();
  const locale = useLocale();
  const [all, setAll] = useState<Exercise[] | null>(null);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  useFocusEffect(
    useCallback(() => {
      loadExercises().then((m) => setAll([...m.values()]));
    }, []),
  );

  if (!all) return <Loading />;
  const shown = filterExercises(all, category, query).sort((a, b) => exerciseName(a, locale).localeCompare(exerciseName(b, locale)));

  return (
    <Screen>
      <Field value={query} onChangeText={setQuery} placeholder={tr('חיפוש תרגיל', 'Search exercises')} />
      <Row style={styles.wrap}>
        <Chip label={tr('הכל', 'All')} selected={category === 'all'} onPress={() => setCategory('all')} />
        {EXERCISE_CATEGORIES.map((c) => (
          <Chip key={c} label={CATEGORY_NAMES[c][locale]} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </Row>
      {shown.map((e) => (
        <Card key={e.id} onPress={() => router.push(`/exercise/${e.id}`)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '700', flex: 1 }}>{exerciseName(e, locale)}</T>
            <T kind="small" style={{ color: e.video_url ? colors.good : colors.textFaint }}>
              {e.video_url ? '▶' : tr('אין סרטון', 'no video')}
            </T>
          </Row>
          <T kind="small">{e.categories.map((c) => CATEGORY_NAMES[c]?.[locale] ?? c).join(' · ')}</T>
        </Card>
      ))}
      <Button kind="secondary" title={tr('+ תרגיל חדש', '+ New exercise')} onPress={() => router.push('/exercise-edit')} />

    </Screen>
  );
}
