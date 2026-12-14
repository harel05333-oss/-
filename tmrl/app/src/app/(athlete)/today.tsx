import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { WorkoutCard } from '../../components/workout-card';
import { Button, Card, Empty, Loading, Screen, T } from '../../components/ui';
import { formatDistance, todayInIsrael } from '../../core/format';
import { must, type PlannedWorkout } from '../../lib/db';
import { dayNames, shortDate, useLocale, useTr } from '../../lib/i18n';
import { clearDraft, readDraft, saveRun, sendCompleted } from '../../lib/run/save';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, space } from '../../lib/theme';

/** The home screen: what to do today, in one look. */
export default function Today() {
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [today, setToday] = useState<PlannedWorkout[] | null>(null);
  const [upcoming, setUpcoming] = useState<PlannedWorkout[]>([]);

  const load = useCallback(async () => {
    if (!profile) return;
    const day = todayInIsrael();
    const rows = (await must(
      supabase
        .from('planned_workouts')
        .select('*')
        .eq('athlete_id', profile.id)
        .gte('day', day)
        .order('day')
        .order('position')
        .limit(12),
    )) as PlannedWorkout[];
    setToday(rows.filter((r) => r.day === day));
    setUpcoming(rows.filter((r) => r.day !== day).slice(0, 4));

    // A run that was cut off by a crash or a dead battery: offer to keep it.
    const draft = await readDraft();
    if (draft && Date.now() - draft.savedAt > 60_000) {
      Alert.alert(tr('ריצה שלא נשמרה', 'Unsaved run'), tr(`נמצאה ריצה (${formatDistance(draft.distance, locale)}) שלא נשמרה. לשמור אותה?`, `Found an unsaved run (${formatDistance(draft.distance, locale)}). Save it?`), [
        { text: tr('מחק', 'Discard'), style: 'destructive', onPress: () => clearDraft() },
        {
          text: tr('שמור', 'Save'),
          onPress: async () => {
            const id = await saveRun(draft, profile.id, locale);
            router.push(`/finish/${id}`);
          },
        },
      ]);
    }

    // Results that never reached the coach or Strava (no signal at the time): send them now.
    const { data: unsent } = await supabase
      .from('completed_workouts')
      .select('id')
      .eq('athlete_id', profile.id)
      .eq('strava_status', 'pending')
      .lt('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
      .limit(5);
    for (const u of unsent ?? []) sendCompleted(u.id).catch(() => undefined);
  }, [profile, locale, tr]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!today) return <Loading />;
  const names = dayNames(locale);
  return (
    <Screen>
      <T kind="muted">{tr(`שלום ${profile?.full_name ?? ''}`, `Hi ${profile?.full_name ?? ''}`)}</T>
      <T kind="title">{tr('האימון של היום', "Today's workout")}</T>
      {today.length === 0 ? (
        <Card>
          <T kind="h2">{tr('יום מנוחה', 'Rest day')}</T>
          <T kind="muted">{tr('אין אימון מתוכנן להיום. תנוח טוב.', 'Nothing planned today. Recover well.')}</T>
        </Card>
      ) : (
        today.map((w) => (
          <View key={w.id} style={{ gap: space.sm }}>
            <WorkoutCard w={w} big />
            {w.status === 'planned' ? (
              <Button big title={tr('לאימון', 'Open workout')} onPress={() => router.push(`/workout/${w.id}`)} />
            ) : null}
          </View>
        ))
      )}
      <T kind="h2" style={{ marginTop: space.lg }}>
        {tr('הבא בתור', 'Coming up')}
      </T>
      {upcoming.length === 0 ? (
        <Empty text={tr('המאמן עוד לא פרסם את האימונים הבאים.', "Your coach hasn't published the next workouts yet.")} />
      ) : (
        upcoming.map((w) => (
          <View key={w.id} style={{ gap: 4 }}>
            <T kind="small" style={{ color: colors.textMuted }}>
              {names[new Date(`${w.day}T12:00:00Z`).getUTCDay()]} · {shortDate(w.day)}
            </T>
            <WorkoutCard w={w} />
          </View>
        ))
      )}
    </Screen>
  );
}
