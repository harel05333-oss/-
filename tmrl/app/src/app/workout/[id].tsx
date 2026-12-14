import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { sportLabel, StatusBadge, Thread } from '../../components/bits';
import { Button, Card, Chip, ErrorText, Loading, Row, Screen, T, styles } from '../../components/ui';
import { WorkoutView } from '../../components/workout-view';
import { addDays, formatClock, formatDistance } from '../../core/format';
import type { AthleteZones, Exercise } from '../../core/types';
import { loadExercises, loadZones, must, parseRange, type PlannedWorkout } from '../../lib/db';
import { dayNames, shortDate, useLocale, useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { callFunction, supabase } from '../../lib/supabase';
import { space } from '../../lib/theme';

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [w, setW] = useState<PlannedWorkout | null>(null);
  const [zones, setZones] = useState<AthleteZones | null>(null);
  const [exercises, setExercises] = useState<Map<string, Exercise>>(new Map());
  const [completedId, setCompletedId] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    const row = (await must(supabase.from('planned_workouts').select('*').eq('id', id).single())) as PlannedWorkout;
    setW(row);
    setZones((await loadZones(row.athlete_id)).zones);
    setExercises(await loadExercises());
    const { data } = await supabase.from('completed_workouts').select('id').eq('planned_id', id).maybeSingle();
    setCompletedId(data?.id ?? null);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load().catch(setError);
    }, [load]),
  );

  if (error) return <Screen><ErrorText error={error} /></Screen>;
  if (!w || !profile) return <Loading />;

  const isCoach = profile.role === 'coach';
  const isMine = profile.id === w.athlete_id;
  const rpe = parseRange(w.target_rpe);
  const hasRun = w.blocks.some((b) => b.type !== 'strength');
  const hasStrength = w.blocks.some((b) => b.type === 'strength');
  const weekStartDay = addDays(w.day, -new Date(`${w.day}T12:00:00Z`).getUTCDay());
  const names = dayNames(locale, true);

  const move = async (day: string) => {
    const { error } = await supabase.rpc('move_workout', { workout: w.id, new_day: day });
    if (error) {
      setError(error);
      return;
    }
    setMoving(false);
    callFunction('notify', { type: 'moved', planned_id: w.id }).catch(() => undefined);
    load();
  };

  const remove = () => {
    const go = async () => {
      await supabase.from('planned_workouts').delete().eq('id', w.id);
      router.back();
    };
    if (Platform.OS === 'web') {
      if (window.confirm(tr('למחוק את האימון?', 'Delete this workout?'))) go();
    } else {
      Alert.alert(tr('למחוק את האימון?', 'Delete this workout?'), '', [
        { text: tr('ביטול', 'Cancel'), style: 'cancel' },
        { text: tr('מחק', 'Delete'), style: 'destructive', onPress: go },
      ]);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: w.title }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <T kind="muted">
          {names[new Date(`${w.day}T12:00:00Z`).getUTCDay()]} {shortDate(w.day)} · {sportLabel(w.sport, tr)}
        </T>
        <StatusBadge status={w.status} />
      </Row>
      <T kind="title">{w.title}</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {w.est_meters ? <T kind="muted">{formatDistance(w.est_meters, locale)}</T> : null}
        {w.est_seconds ? <T kind="muted">· ~{formatClock(w.est_seconds)}</T> : null}
        {rpe ? <T kind="muted">· {tr(`מאמץ ${rpe.min}–${rpe.max}`, `effort ${rpe.min}–${rpe.max}`)}</T> : null}
      </Row>
      {w.moved_from ? <T kind="small">{tr(`הוזז מ-${shortDate(w.moved_from)}`, `Moved from ${shortDate(w.moved_from)}`)}</T> : null}
      {w.coach_note ? (
        <Card>
          <T kind="small">{tr('הערת המאמן', "Coach's note")}</T>
          <T>{w.coach_note}</T>
        </Card>
      ) : null}
      {w.description ? <T kind="muted">{w.description}</T> : null}

      <WorkoutView blocks={w.blocks} zones={zones} exercises={exercises} />

      {isMine && w.status === 'planned' ? (
        <>
          {hasRun && !hasStrength ? (
            <>
              <Button big title={tr('התחל ריצה', 'Start run')} onPress={() => router.push(`/run/${w.id}`)} />
              <Button kind="secondary" title={tr('התחל בהליכון', 'Start on treadmill')} onPress={() => router.push(`/run/${w.id}?treadmill=1`)} />
            </>
          ) : (
            <Button big title={tr('התחל אימון', 'Start workout')} onPress={() => router.push(`/strength/${w.id}`)} />
          )}
          {profile.can_move_workouts ? (
            moving ? (
              <Card>
                <T kind="small">{tr('להזיז ליום:', 'Move to:')}</T>
                <Row style={styles.wrap}>
                  {Array.from({ length: 7 }, (_, i) => addDays(weekStartDay, i)).map((d, i) => (
                    <Chip key={d} label={`${names[i]} ${shortDate(d)}`} selected={d === w.day} onPress={() => move(d)} />
                  ))}
                </Row>
              </Card>
            ) : (
              <Button kind="ghost" title={tr('הזז ליום אחר', 'Move to another day')} onPress={() => setMoving(true)} />
            )
          ) : null}
        </>
      ) : null}

      {completedId ? <Button kind="secondary" title={tr('לסיכום האימון', 'See the result')} onPress={() => router.push(`/result/${completedId}`)} /> : null}

      {isCoach ? (
        <Row>
          <Button style={{ flex: 1 }} kind="secondary" title={tr('עריכה', 'Edit')} onPress={() => router.push(`/builder?planned=${w.id}`)} />
          <Button style={{ flex: 1 }} kind="danger" title={tr('מחיקה', 'Delete')} onPress={remove} />
        </Row>
      ) : null}

      <T kind="h2" style={{ marginTop: space.md }}>
        {tr('תגובות', 'Comments')}
      </T>
      <Thread athleteId={w.athlete_id} plannedId={w.id} inline />
    </Screen>
  );
}
