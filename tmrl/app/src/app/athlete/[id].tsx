import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, Switch, View } from 'react-native';
import { VolumeBars } from '../../components/charts';
import { Button, Card, ErrorText, Field, Loading, Row, Screen, T } from '../../components/ui';
import { WorkoutCard } from '../../components/workout-card';
import { addDays, formatDistance, isoDay, todayInIsrael, weekStart } from '../../core/format';
import { must, type PlannedWorkout, type Profile } from '../../lib/db';
import { dayNames, shortDate, useLocale, useTr } from '../../lib/i18n';
import { callFunction, supabase } from '../../lib/supabase';
import { colors, space } from '../../lib/theme';

const COPY_COLUMNS = [
  'title', 'sport', 'category', 'description', 'coach_note', 'blocks', 'target_rpe', 'est_meters', 'est_seconds', 'template_id', 'position',
] as const;

function confirm(title: string, message: string, ok: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n${message}`)) ok();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'OK', onPress: ok }]);
}

/** The coach's view of one athlete: the week editor, publishing, trend. */
export default function AthleteScreen() {
  const params = useLocalSearchParams<{ id: string; week?: string }>();
  const id = params.id;
  const tr = useTr();
  const locale = useLocale();
  const [start, setStart] = useState(() => params.week ?? isoDay(weekStart(new Date(`${todayInIsrael()}T12:00:00Z`))));
  const [athlete, setAthlete] = useState<Profile | null>(null);
  const [rows, setRows] = useState<PlannedWorkout[] | null>(null);
  const [note, setNote] = useState('');
  const [published, setPublished] = useState<string | null>(null);
  const [volume, setVolume] = useState<{ week_start: string; meters: number }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, w, wk, v] = await Promise.all([
        must(supabase.from('profiles').select('*').eq('id', id).single()),
        must(
          supabase.from('planned_workouts').select('*').eq('athlete_id', id).gte('day', start).lte('day', addDays(start, 6)).order('day').order('position'),
        ),
        supabase.from('weeks').select('*').eq('athlete_id', id).eq('week_start', start).maybeSingle(),
        supabase.rpc('weekly_volume', { athlete: id, weeks: 8 }),
      ]);
      setAthlete(p as unknown as Profile);
      setRows(w as PlannedWorkout[]);
      setNote(wk.data?.note ?? '');
      setPublished(wk.data?.published_at ?? null);
      setVolume((v.data as { week_start: string; meters: number }[]) ?? []);
    } catch (e) {
      setError(e);
    }
  }, [id, start]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const saveNote = () =>
    run('note', async () => {
      await must(supabase.from('weeks').upsert({ athlete_id: id, week_start: start, note: note.trim() || null }).select().single());
    });

  const publish = () =>
    run('publish', async () => {
      await must(
        supabase
          .from('weeks')
          .upsert({ athlete_id: id, week_start: start, note: note.trim() || null, published_at: new Date().toISOString() })
          .select()
          .single(),
      );
      await callFunction('notify', { type: 'week', athlete_id: id, week_start: start }).catch(() => undefined);
    });

  const unpublish = () =>
    run('publish', async () => {
      await must(supabase.from('weeks').update({ published_at: null }).eq('athlete_id', id).eq('week_start', start).select().single());
    });

  /** Copies every workout of week `from` into week `to`, same weekdays. */
  const copyWeek = (from: string, to: string) =>
    run('copy', async () => {
      const src = (await must(
        supabase.from('planned_workouts').select('*').eq('athlete_id', id).gte('day', from).lte('day', addDays(from, 6)),
      )) as PlannedWorkout[];
      if (!src.length) throw new Error(tr('אין אימונים בשבוע הזה להעתקה', 'No workouts in that week to copy'));
      const offset = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
      const copies = src.map((w) => {
        const row: Record<string, unknown> = { athlete_id: id, day: addDays(w.day, offset) };
        for (const c of COPY_COLUMNS) row[c] = w[c];
        return row;
      });
      await must(supabase.from('planned_workouts').insert(copies).select('id'));
    });

  const toggleMove = (v: boolean) =>
    run('move', async () => {
      await must(supabase.from('profiles').update({ can_move_workouts: v }).eq('id', id).select('id').single());
    });

  if (!athlete || rows === null) return error ? <Screen><ErrorText error={error} /></Screen> : <Loading />;

  const names = dayNames(locale);
  const today = todayInIsrael();
  const planned = rows.reduce((s, w) => s + (w.est_meters ?? 0), 0);
  const done = rows.filter((w) => w.status === 'completed' || w.status === 'partial').length;

  return (
    <Screen>
      <Stack.Screen options={{ title: athlete.full_name }} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Button kind="secondary" title={tr('זונים', 'Zones')} onPress={() => router.push(`/zones/${id}`)} />
        <Button kind="secondary" title={tr("צ'אט", 'Chat')} onPress={() => router.push(`/chat/${id}`)} />
      </Row>

      <Row style={{ justifyContent: 'space-between' }}>
        <Button kind="ghost" title={tr('‹ קודם', '‹ Prev')} onPress={() => setStart(addDays(start, -7))} />
        <T kind="h2">
          {shortDate(start)} – {shortDate(addDays(start, 6))}
        </T>
        <Button kind="ghost" title={tr('הבא ›', 'Next ›')} onPress={() => setStart(addDays(start, 7))} />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontWeight: '700', color: published ? colors.good : colors.warn }}>
            {published ? tr('✓ פורסם למתאמן', '✓ Published') : tr('טיוטה – המתאמן עוד לא רואה', 'Draft – the athlete cannot see it yet')}
          </T>
          {published ? (
            <Button kind="ghost" title={tr('בטל פרסום', 'Unpublish')} onPress={unpublish} loading={busy === 'publish'} />
          ) : null}
        </Row>
        <T kind="muted">
          {tr(`${done}/${rows.length} בוצעו · ${formatDistance(planned, locale)} מתוכננים`, `${done}/${rows.length} done · ${formatDistance(planned, locale)} planned`)}
        </T>
        <Field label={tr('הערה לשבוע', 'Note for the week')} value={note} onChangeText={setNote} onBlur={saveNote} multiline maxLength={1000} />
        {!published ? (
          <Button title={tr('פרסם שבוע ושלח התראה', 'Publish week and notify')} onPress={publish} loading={busy === 'publish'} disabled={!rows.length} />
        ) : null}
      </Card>
      <ErrorText error={error} />

      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(start, i);
        const list = rows.filter((w) => w.day === day);
        return (
          <View key={day} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T kind="small" style={{ color: day === today ? colors.accent : colors.textMuted, fontWeight: day === today ? '800' : '400' }}>
                {names[i]} · {shortDate(day)}
              </T>
              <Button kind="ghost" title="+" onPress={() => router.push(`/builder?athlete=${id}&day=${day}`)} />
            </Row>
            {list.map((w) => (
              <WorkoutCard key={w.id} w={w} />
            ))}
          </View>
        );
      })}

      <Row style={{ flexWrap: 'wrap' }}>
        <Button
          kind="secondary"
          title={tr('העתק את השבוע הקודם לכאן', 'Copy last week here')}
          loading={busy === 'copy'}
          onPress={() => confirm(tr('העתקת שבוע', 'Copy week'), tr('כל אימוני השבוע הקודם יתווספו לשבוע הזה.', "All of last week's workouts will be added to this week."), () => copyWeek(addDays(start, -7), start))}
        />
        <Button
          kind="secondary"
          title={tr('העתק לשבוע הבא', 'Copy to next week')}
          loading={busy === 'copy'}
          onPress={() => confirm(tr('העתקת שבוע', 'Copy week'), tr('כל אימוני השבוע יתווספו לשבוע הבא.', "This week's workouts will be added to next week."), () => copyWeek(start, addDays(start, 7)))}
        />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ flex: 1 }}>{tr('המתאמן יכול להזיז אימונים בתוך השבוע', 'Athlete may move workouts within the week')}</T>
          <Switch value={athlete.can_move_workouts} onValueChange={toggleMove} disabled={busy === 'move'} />
        </Row>
      </Card>

      {volume.length ? (
        <Card>
          <T kind="h2">{tr('נפח ריצה שבועי', 'Weekly running volume')}</T>
          <VolumeBars data={volume.map((v) => ({ label: shortDate(v.week_start), value: v.meters / 1000 }))} unit={tr('ק"מ', 'km')} />
        </Card>
      ) : null}
      <View style={{ height: space.xl }} />
    </Screen>
  );
}
