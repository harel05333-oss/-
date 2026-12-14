import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { sportLabel } from '../../components/bits';
import { Button, Card, Chip, Empty, ErrorText, Loading, Row, Screen, T, styles } from '../../components/ui';
import { formatClock, formatDistance } from '../../core/format';
import { starterTemplates } from '../../core/starters';
import type { WorkoutCategory } from '../../core/types';
import { WORKOUT_CATEGORIES } from '../../lib/categories';
import { must, type Template } from '../../lib/db';
import { useLocale, useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { workoutRow } from '../../lib/workouts';

/** The coach's template gallery, with the classic starters one tap away. */
export default function Library() {
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [rows, setRows] = useState<Template[] | null>(null);
  const [filter, setFilter] = useState<WorkoutCategory | 'all'>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setRows((await must(supabase.from('workout_templates').select('*').order('category').order('title'))) as Template[]);
    } catch (e) {
      setError(e);
      setRows([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const addStarters = async () => {
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      const have = new Set((rows ?? []).map((r) => r.title));
      const add = starterTemplates()
        .filter((w) => !have.has(w.title))
        .map((w) => ({ coach_id: profile.id, ...workoutRow(w, null) }));
      if (add.length) await must(supabase.from('workout_templates').insert(add).select('id'));
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (!rows) return <Loading />;
  const used = [...new Set(rows.map((r) => r.category))];
  const shown = filter === 'all' ? rows : rows.filter((r) => r.category === filter);

  return (
    <Screen>
      <Row>
        <Button style={{ flex: 1 }} title={tr('+ אימון ריצה', '+ Run workout')} onPress={() => router.push('/builder?sport=run')} />
        <Button style={{ flex: 1 }} title={tr('+ אימון כוח', '+ Strength workout')} onPress={() => router.push('/builder?sport=strength')} />
      </Row>
      {used.length > 1 ? (
        <Row style={styles.wrap}>
          <Chip label={tr('הכל', 'All')} selected={filter === 'all'} onPress={() => setFilter('all')} />
          {used.map((c) => (
            <Chip key={c} label={WORKOUT_CATEGORIES[c]?.[locale] ?? c} selected={filter === c} onPress={() => setFilter(c)} />
          ))}
        </Row>
      ) : null}
      <ErrorText error={error} />
      {rows.length === 0 ? <Empty text={tr('הספרייה ריקה. הוסף את אימוני הבסיס או בנה אימון חדש.', 'Your library is empty. Add the starter workouts or build a new one.')} /> : null}
      {shown.map((t) => (
        <Card key={t.id} onPress={() => router.push(`/builder?template=${t.id}`)}>
          <T kind="h2">{t.title}</T>
          <T kind="muted">
            {[
              WORKOUT_CATEGORIES[t.category]?.[locale] ?? t.category,
              sportLabel(t.sport, tr),
              t.est_meters ? formatDistance(t.est_meters, locale) : '',
              t.est_seconds ? `~${formatClock(t.est_seconds)}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </T>
        </Card>
      ))}
      <Button kind="ghost" title={tr('הוסף אימוני בסיס לספרייה', 'Add starter workouts')} onPress={addStarters} loading={busy} />
    </Screen>
  );
}
