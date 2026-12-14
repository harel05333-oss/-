import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Thread } from '../../components/bits';
import { PaceChart, RouteMap } from '../../components/charts';
import { Button, Card, ErrorText, Loading, Row, Screen, Stat, T } from '../../components/ui';
import { stepColor } from '../../components/workout-view';
import type { TrackPoint } from '../../core/engine';
import { describeDuration, STEP_NAMES } from '../../core/expand';
import { formatClock, formatDistance, formatPace } from '../../core/format';
import { describeEffort } from '../../core/rpe';
import { describeSet } from '../../core/strength';
import type { Exercise, SetSpec } from '../../core/types';
import { exerciseName, loadExercises, must, parseRange, type Completed, type PlannedWorkout, type SetLog } from '../../lib/db';
import { shortDate, useLocale, useTr } from '../../lib/i18n';
import { sendCompleted } from '../../lib/run/save';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, space } from '../../lib/theme';

const FEELINGS = ['', '😫', '😕', '😐', '🙂', '🤩'];

/** Green: inside the target. Yellow: within 5 s. Red: further off. */
function paceColor(pace: number | null, target?: { fast: number; slow: number }) {
  if (!pace || !target) return colors.text;
  if (pace >= target.fast && pace <= target.slow) return colors.good;
  if (pace >= target.fast - 5 && pace <= target.slow + 5) return colors.warn;
  return colors.bad;
}

/** Splits per kilometre, from the saved track. */
function kmSplits(track: TrackPoint[]) {
  const out: { km: number; sec: number; gain: number }[] = [];
  let lastT = 0;
  let next = 1000;
  let lastAlt: number | null = track[0]?.[3] ?? null;
  let gain = 0;
  for (const p of track) {
    if (p[3] != null && lastAlt != null && p[3] - lastAlt > 0) gain += p[3] - lastAlt;
    if (p[3] != null) lastAlt = p[3];
    if (p[4] >= next) {
      out.push({ km: next / 1000, sec: p[0] - lastT, gain: Math.round(gain) });
      lastT = p[0];
      next += 1000;
      gain = 0;
    }
  }
  return out;
}

export default function Result() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [w, setW] = useState<Completed | null>(null);
  const [planned, setPlanned] = useState<PlannedWorkout | null>(null);
  const [athleteName, setAthleteName] = useState('');
  const [track, setTrack] = useState<TrackPoint[]>([]);
  const [sets, setSets] = useState<SetLog[]>([]);
  const [exercises, setExercises] = useState<Map<string, Exercise>>(new Map());
  const [error, setError] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    const row = (await must(supabase.from('completed_workouts').select('*').eq('id', id).single())) as Completed;
    setW(row);
    const [p, t, s, ex, a] = await Promise.all([
      row.planned_id ? supabase.from('planned_workouts').select('*').eq('id', row.planned_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from('workout_tracks').select('points').eq('completed_id', id).maybeSingle(),
      supabase.from('set_logs').select('*').eq('completed_id', id).order('block_index').order('exercise_index').order('set_index'),
      loadExercises(),
      supabase.from('profiles').select('full_name').eq('id', row.athlete_id).maybeSingle(),
    ]);
    setPlanned((p.data as PlannedWorkout) ?? null);
    setTrack(((t.data?.points as TrackPoint[]) ?? []) as TrackPoint[]);
    setSets((s.data as SetLog[]) ?? []);
    setExercises(ex);
    setAthleteName(a.data?.full_name ?? '');
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load().catch(setError);
    }, [load]),
  );

  if (error) return <Screen><ErrorText error={error} /></Screen>;
  if (!w) return <Loading />;

  const target = parseRange(planned?.target_rpe);
  const steps = w.steps_snapshot ?? [];
  const isCoach = profile?.role === 'coach';
  const stravaText: Record<Completed['strava_status'], string> = {
    pending: tr('ממתין לשליחה', 'Waiting to send'),
    uploading: tr('עולה לסטראבה…', 'Uploading…'),
    done: tr('בסטראבה ✓', 'On Strava ✓'),
    error: tr('השליחה נכשלה', 'Upload failed'),
    skipped: tr('סטראבה לא מחובר', 'Strava not connected'),
  };

  // Strength: group logged sets by exercise.
  const groups = new Map<string, SetLog[]>();
  for (const s of sets) {
    const key = `${s.block_index}-${s.exercise_index}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: w.title }} />
      {isCoach && athleteName ? <T kind="muted">{athleteName}</T> : null}
      <T kind="title">{w.title}</T>
      <T kind="muted">
        {shortDate(w.started_at.slice(0, 10))} · {new Date(w.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        {w.treadmill ? ` · ${tr('הליכון', 'Treadmill')}` : ''}
      </T>

      <Card>
        <Row>
          {w.distance_m ? <Stat label={tr('מרחק', 'Distance')} value={formatDistance(w.distance_m, locale)} /> : null}
          {w.moving_s ? <Stat label={tr('זמן', 'Time')} value={formatClock(w.moving_s)} /> : null}
          {w.avg_pace ? <Stat label={tr('קצב ממוצע', 'Avg pace')} value={formatPace(w.avg_pace)} /> : null}
          {w.volume_kg ? <Stat label={tr('נפח (ק"ג)', 'Volume (kg)')} value={String(w.volume_kg)} /> : null}
        </Row>
        {w.elev_gain_m != null ? (
          <Row>
            <Stat label={tr('עלייה מצטברת', 'Total climb')} value={`${w.elev_gain_m} ${tr("מ'", 'm')}`} />
            <Stat label={tr('ירידה מצטברת', 'Total descent')} value={`${w.elev_loss_m ?? 0} ${tr("מ'", 'm')}`} />
          </Row>
        ) : null}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T kind="h2">{tr('תחושת מאמץ', 'Effort')}</T>
          <T kind="h2" style={{ color: w.rpe && target ? (w.rpe >= target.min && w.rpe <= target.max ? colors.good : colors.warn) : colors.text }}>
            {w.rpe ?? '–'}/10 {w.feeling ? FEELINGS[w.feeling] : ''}
          </T>
        </Row>
        {target ? <T kind="small">{tr(`יעד: ${target.min}–${target.max}`, `Target: ${target.min}–${target.max}`)}</T> : null}
        {w.pain ? <T style={{ color: colors.bad, fontWeight: '700' }}>{tr('⚠ דיווח על כאב / פציעה', '⚠ Reported pain / injury')}</T> : null}
        {w.note ? <T>“{w.note}”</T> : null}
      </Card>

      {track.length > 1 ? (
        <>
          <RouteMap track={track} results={w.step_results} steps={steps} />
          <PaceChart track={track} results={w.step_results} steps={steps} />
        </>
      ) : null}

      {w.step_results.length ? (
        <Card>
          <T kind="h2">{tr('צעד אחרי צעד', 'Step by step')}</T>
          {w.step_results.map((r) => {
            const s = steps[r.index];
            if (!s) return null;
            return (
              <Row key={r.index} style={{ alignItems: 'stretch', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ width: 4, borderRadius: 2, backgroundColor: stepColor(s.kind) }} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>
                    {STEP_NAMES[locale][s.kind]}
                    {s.rep ? ` ${s.rep.n}/${s.rep.of}` : ''}
                    {r.cutShort ? tr(' · נעצר מוקדם', ' · cut short') : ''}
                  </T>
                  <T kind="small">
                    {tr('מתוכנן:', 'Plan:')} {describeDuration(s.duration, locale)}
                    {s.pace ? ` · ${formatPace(s.pace.fast)}–${formatPace(s.pace.slow)}` : ''}
                    {s.zone ? ` · Z${s.zone}` : ''}
                    {s.rpe ? ` · ${describeEffort(s.rpe, locale, false)}` : ''}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T style={{ fontWeight: '700', color: paceColor(r.pace, s.pace), fontVariant: ['tabular-nums'] }}>{formatPace(r.pace)}</T>
                  <T kind="small">
                    {r.distance ? formatDistance(r.distance, locale) : ''} · {formatClock(r.seconds)}
                  </T>
                </View>
              </Row>
            );
          })}
        </Card>
      ) : null}

      {track.length > 1 ? (
        <Card>
          <T kind="h2">{tr('פיצולים לק"מ', 'Kilometre splits')}</T>
          {kmSplits(track).map((k) => (
            <Row key={k.km} style={{ justifyContent: 'space-between' }}>
              <T>{k.km}</T>
              <T style={{ fontVariant: ['tabular-nums'] }}>{formatPace(k.sec)}</T>
              <T kind="small">+{k.gain}{tr("מ'", 'm')}</T>
            </Row>
          ))}
        </Card>
      ) : null}

      {groups.size ? (
        <Card>
          <T kind="h2">{tr('סטים', 'Sets')}</T>
          {[...groups.values()].map((list) => (
            <View key={`${list[0].block_index}-${list[0].exercise_index}`} style={{ gap: 2, paddingVertical: 4 }}>
              <T style={{ fontWeight: '700' }}>{exerciseName(exercises.get(list[0].exercise_id), locale, list[0].exercise_id)}</T>
              {list.map((s) => (
                <Row key={s.id} style={{ justifyContent: 'space-between' }}>
                  <T kind="small">
                    {tr('סט', 'Set')} {s.set_index + 1} · {tr('מתוכנן', 'plan')} {describeSet(s.planned as unknown as SetSpec, locale)}
                  </T>
                  <T style={{ color: s.done ? colors.text : colors.textFaint, fontVariant: ['tabular-nums'] }}>
                    {s.done ? `${s.seconds ? `${s.seconds}″` : s.reps ?? '-'}${s.weight_kg ? ` × ${s.weight_kg}` : ''}` : tr('דולג', 'skipped')}
                  </T>
                </Row>
              ))}
            </View>
          ))}
        </Card>
      ) : null}

      {w.timed_results?.length ? (
        <Card>
          {w.timed_results.map((t, i) => (
            <T key={i}>
              {t.rounds != null ? tr(`${t.rounds} סבבים + ${t.reps ?? 0} חזרות`, `${t.rounds} rounds + ${t.reps ?? 0} reps`) : ''}
              {t.seconds ? ` · ${formatClock(t.seconds)}` : ''}
            </T>
          ))}
        </Card>
      ) : null}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T>Strava</T>
          <T style={{ color: w.strava_status === 'done' ? colors.good : w.strava_status === 'error' ? colors.bad : colors.textMuted }}>{stravaText[w.strava_status]}</T>
        </Row>
        {w.strava_error && !isCoach ? <T kind="small">{w.strava_error}</T> : null}
        {!isCoach && (w.strava_status === 'error' || w.strava_status === 'pending') ? (
          <Button
            kind="secondary"
            title={tr('נסה שוב', 'Try again')}
            loading={retrying}
            onPress={async () => {
              setRetrying(true);
              await sendCompleted(w.id).catch(() => undefined);
              setRetrying(false);
              load();
            }}
          />
        ) : null}
      </Card>

      {w.planned_id ? (
        <>
          <T kind="h2" style={{ marginTop: space.md }}>{tr('תגובות', 'Comments')}</T>
          <Thread athleteId={w.athlete_id} plannedId={w.planned_id} inline />
        </>
      ) : null}
    </Screen>
  );
}
