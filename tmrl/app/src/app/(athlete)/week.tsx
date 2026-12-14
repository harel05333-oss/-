import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Loading, Row, Screen, T } from '../../components/ui';
import { addDays, formatDistance, isoDay, todayInIsrael, weekStart } from '../../core/format';
import { must, type PlannedWorkout } from '../../lib/db';
import { dayNames, shortDate, useLocale, useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, space } from '../../lib/theme';
import { WorkoutCard } from '../../components/workout-card';

/** Sunday to Saturday, with arrows to earlier weeks. */
export default function Week() {
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [start, setStart] = useState(() => isoDay(weekStart(new Date(`${todayInIsrael()}T12:00:00Z`))));
  const [rows, setRows] = useState<PlannedWorkout[] | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    setRows(null);
    const [w, wk] = await Promise.all([
      must(
        supabase
          .from('planned_workouts')
          .select('*')
          .eq('athlete_id', profile.id)
          .gte('day', start)
          .lte('day', addDays(start, 6))
          .order('day')
          .order('position'),
      ),
      supabase.from('weeks').select('note').eq('athlete_id', profile.id).eq('week_start', start).maybeSingle(),
    ]);
    setRows(w as PlannedWorkout[]);
    setNote(wk.data?.note ?? null);
  }, [profile, start]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const names = dayNames(locale);
  const today = todayInIsrael();
  const total = (rows ?? []).reduce((s, w) => s + (w.est_meters ?? 0), 0);
  const done = (rows ?? []).filter((w) => w.status === 'completed' || w.status === 'partial').length;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button kind="ghost" title={tr('‹ קודם', '‹ Prev')} onPress={() => setStart(addDays(start, -7))} />
        <T kind="h2">
          {shortDate(start)} – {shortDate(addDays(start, 6))}
        </T>
        <Button kind="ghost" title={tr('הבא ›', 'Next ›')} onPress={() => setStart(addDays(start, 7))} />
      </Row>
      {rows === null ? (
        <Loading />
      ) : (
        <>
          <T kind="muted">
            {tr(`${done} מתוך ${rows.length} אימונים · ${formatDistance(total, locale)} מתוכננים`, `${done} of ${rows.length} workouts · ${formatDistance(total, locale)} planned`)}
          </T>
          {note ? (
            <Card>
              <T kind="small">{tr('הערת המאמן לשבוע', "Coach's note for the week")}</T>
              <T>{note}</T>
            </Card>
          ) : null}
          {Array.from({ length: 7 }, (_, i) => {
            const day = addDays(start, i);
            const list = rows.filter((w) => w.day === day);
            return (
              <View key={day} style={{ gap: 4 }}>
                <T kind="small" style={{ color: day === today ? colors.accent : colors.textMuted, fontWeight: day === today ? '800' : '400' }}>
                  {names[i]} · {shortDate(day)}
                </T>
                {list.length ? list.map((w) => <WorkoutCard key={w.id} w={w} />) : <T kind="small">{tr('מנוחה', 'Rest')}</T>}
              </View>
            );
          })}
        </>
      )}
      <View style={{ height: space.xl }} />
    </Screen>
  );
}
