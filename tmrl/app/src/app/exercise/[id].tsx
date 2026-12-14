import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ExerciseVideo } from '../../components/exercise-video';
import { Button, Card, Loading, Row, Screen, T, styles } from '../../components/ui';
import { Chip } from '../../components/ui';
import type { Exercise } from '../../core/types';
import { exerciseName, loadExercises } from '../../lib/db';
import { CATEGORY_NAMES } from '../../lib/categories';
import { useLocale, useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';

/** An exercise with its demo video, tips and category. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const locale = useLocale();
  const tr = useTr();
  const { profile } = useSession();
  const [ex, setEx] = useState<Exercise | null | undefined>(undefined);

  useEffect(() => {
    loadExercises().then((m) => setEx(m.get(id) ?? null));
  }, [id]);

  if (ex === undefined) return <Loading />;
  if (ex === null) return <Screen><T>{tr('התרגיל לא נמצא', 'Exercise not found')}</T></Screen>;
  const tips = locale === 'he' ? ex.tips_he : ex.tips_en;

  return (
    <Screen>
      <Stack.Screen options={{ title: exerciseName(ex, locale) }} />
      <T kind="title">{exerciseName(ex, locale)}</T>
      <T kind="muted">{locale === 'he' ? ex.name_en : ex.name_he}</T>
      <ExerciseVideo exercise={ex} />
      <Row style={styles.wrap}>
        {ex.categories.map((c) => (
          <Chip key={c} label={CATEGORY_NAMES[c]?.[locale] ?? c} />
        ))}
        {ex.equipment ? <Chip label={ex.equipment} /> : null}
      </Row>
      {tips.length ? (
        <Card>
          <T kind="h2">{tr('איך עושים את זה נכון', 'How to do it right')}</T>
          {tips.map((t, i) => (
            <T key={i}>• {t}</T>
          ))}
        </Card>
      ) : null}
      {profile?.role === 'coach' && ex.musclewiki_id ? (
        <T kind="small">MuscleWiki #{ex.musclewiki_id}{ex.musclewiki_name ? ` · ${ex.musclewiki_name}` : ''}</T>
      ) : null}
      {profile?.role === 'coach' ? (
        <Button kind="secondary" title={tr('עריכה', 'Edit')} onPress={() => router.push(`/exercise-edit?id=${ex.id}`)} />
      ) : null}
    </Screen>
  );
}
