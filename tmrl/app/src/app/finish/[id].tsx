import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Card, ErrorText, Field, Loading, Row, Screen, T } from '../../components/ui';
import { formatClock, formatDistance, formatPace } from '../../core/format';
import { must, parseRange, type Completed } from '../../lib/db';
import { useLocale, useTr } from '../../lib/i18n';
import { sendCompleted } from '../../lib/run/save';
import { supabase } from '../../lib/supabase';
import { colors, radius, space } from '../../lib/theme';

const RPE_HE = ['', 'מנוחה כמעט', 'קל מאוד', 'קל', 'נוח', 'בינוני', 'קצת קשה', 'קשה', 'קשה מאוד', 'כמעט מקסימום', 'מקסימום'];
const RPE_EN = ['', 'Barely moving', 'Very easy', 'Easy', 'Comfortable', 'Moderate', 'Somewhat hard', 'Hard', 'Very hard', 'Near max', 'Max effort'];
const FEELINGS = ['😫', '😕', '😐', '🙂', '🤩'];

/** Right after a workout: how hard was it, how did it feel, anything for the coach. */
export default function Finish() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tr = useTr();
  const locale = useLocale();
  const [w, setW] = useState<Completed | null>(null);
  const [target, setTarget] = useState<{ min: number; max: number } | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);
  const [feeling, setFeeling] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [pain, setPain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    (async () => {
      const row = (await must(supabase.from('completed_workouts').select('*').eq('id', id).single())) as Completed;
      setW(row);
      if (row.planned_id) {
        const { data } = await supabase.from('planned_workouts').select('target_rpe').eq('id', row.planned_id).maybeSingle();
        setTarget(parseRange(data?.target_rpe));
      }
    })().catch(setError);
  }, [id]);

  if (!w) return error ? <Screen><ErrorText error={error} /></Screen> : <Loading />;

  const save = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('completed_workouts').update({ rpe, feeling, note: note.trim() || null, pain }).eq('id', id);
    if (error) {
      setError(error);
      setBusy(false);
      return;
    }
    // Coach notification and Strava. If there is no signal it is retried from the home screen.
    sendCompleted(id).catch(() => undefined);
    router.replace(`/result/${id}`);
  };

  return (
    <Screen>
      <T kind="title">{tr('כל הכבוד! 💪', 'Well done! 💪')}</T>
      <Card>
        <Row style={{ justifyContent: 'space-around' }}>
          {w.distance_m ? <T kind="h2">{formatDistance(w.distance_m, locale)}</T> : null}
          {w.moving_s ? <T kind="h2">{formatClock(w.moving_s)}</T> : null}
          {w.avg_pace ? <T kind="h2">{formatPace(w.avg_pace)}/{tr('ק"מ', 'km')}</T> : null}
          {w.volume_kg ? <T kind="h2">{w.volume_kg} {tr('ק"ג', 'kg')}</T> : null}
        </Row>
      </Card>

      <T kind="h2">{tr('כמה קשה היה? (1–10)', 'How hard was it? (1–10)')}</T>
      {target ? (
        <T kind="muted">{tr(`המאמן כיוון ל-${target.min}–${target.max}`, `Your coach aimed for ${target.min}–${target.max}`)}</T>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const inTarget = target && n >= target.min && n <= target.max;
          return (
            <Pressable
              key={n}
              onPress={() => setRpe(n)}
              style={{
                width: 52,
                height: 52,
                borderRadius: radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: rpe === n ? colors.accent : colors.cardRaised,
                borderWidth: 2,
                borderColor: inTarget ? colors.good : 'transparent',
              }}
            >
              <T kind="h2">{n}</T>
            </Pressable>
          );
        })}
      </View>
      {rpe ? <T kind="muted">{(locale === 'he' ? RPE_HE : RPE_EN)[rpe]}</T> : null}

      <T kind="h2">{tr('איך הרגשת?', 'How did you feel?')}</T>
      <Row>
        {FEELINGS.map((f, i) => (
          <Pressable
            key={f}
            onPress={() => setFeeling(i + 1)}
            style={{ padding: space.sm, borderRadius: radius.md, backgroundColor: feeling === i + 1 ? colors.accentSoft : 'transparent' }}
          >
            <T style={{ fontSize: 34 }}>{f}</T>
          </Pressable>
        ))}
      </Row>

      <Field label={tr('משהו למאמן?', 'Anything for your coach?')} value={note} onChangeText={setNote} multiline />

      <Pressable onPress={() => setPain(!pain)}>
        <Row>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: pain ? colors.bad : colors.border, backgroundColor: pain ? colors.bad : 'transparent' }} />
          <T>{tr('הרגשתי כאב או פציעה', 'I felt pain or an injury')}</T>
        </Row>
      </Pressable>

      <Button big title={tr('שמור ושלח למאמן', 'Save and send to coach')} onPress={save} loading={busy} disabled={!rpe} />
      <ErrorText error={error} />
    </Screen>
  );
}
