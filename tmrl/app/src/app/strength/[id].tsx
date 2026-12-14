import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ExerciseVideo } from '../../components/exercise-video';
import { Button, Card, ErrorText, Field, Loading, Row, Screen, T } from '../../components/ui';
import { formatName } from '../../components/workout-view';
import { describeRunBlocks } from '../../core/expand';
import { formatClock } from '../../core/format';
import { describeSet, expandStrength, type StrengthItem } from '../../core/strength';
import type { AthleteZones, Exercise, SetSpec, StrengthBlock } from '../../core/types';
import { exerciseName, loadExercises, loadZones, must, type PlannedWorkout } from '../../lib/db';
import { useLocale, useTr } from '../../lib/i18n';
import { buzz, speak } from '../../lib/run/feedback';
import { saveStrength } from '../../lib/run/save';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, radius, space } from '../../lib/theme';

type Item = StrengthItem | { kind: 'run'; blockIndex: number; text: string };

interface Logged {
  reps: string;
  weight: string;
  seconds: string;
  done: boolean;
}

interface LastSet {
  set_index: number;
  reps: number | null;
  weight_kg: number | null;
  seconds: number | null;
}

/** Builds the order of the workout: run blocks of a mixed workout stay where the coach put them. */
function buildItems(w: PlannedWorkout, zones: AthleteZones | null, locale: 'he' | 'en'): Item[] {
  const strength = expandStrength(w.blocks);
  const out: Item[] = [];
  w.blocks.forEach((b, i) => {
    if (b.type === 'strength') out.push(...strength.filter((s) => s.blockIndex === i));
    else out.push({ kind: 'run', blockIndex: i, text: describeRunBlocks([b], locale, zones)[0] });
  });
  return out;
}

export default function StrengthScreen() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [w, setW] = useState<PlannedWorkout | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [exercises, setExercises] = useState<Map<string, Exercise>>(new Map());
  const [last, setLast] = useState<Record<string, LastSet[]>>({});
  const [pos, setPos] = useState(0);
  const [log, setLog] = useState<Record<number, Logged>>({});
  const [timed, setTimed] = useState<Record<number, { rounds?: string; reps?: string; seconds?: number }>>({});
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null);
  const [clock, setClock] = useState<{ start: number; running: boolean } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const startedAt = useRef(Date.now());
  const lastBeep = useRef(-1);

  useEffect(() => {
    (async () => {
      const row = (await must(supabase.from('planned_workouts').select('*').eq('id', id).single())) as PlannedWorkout;
      const [{ zones }, ex] = await Promise.all([loadZones(row.athlete_id), loadExercises()]);
      setW(row);
      setExercises(ex);
      setItems(buildItems(row, zones, locale));
      const ids = [...new Set(row.blocks.flatMap((b) => (b.type === 'strength' ? b.exercises.map((e) => e.exerciseId) : [])))];
      const lastEntries = await Promise.all(
        ids.map(async (e) => [e, ((await supabase.rpc('last_sets', { exercise: e })).data ?? []) as LastSet[]] as const),
      );
      setLast(Object.fromEntries(lastEntries));
    })().catch(setError);
  }, [id, locale]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const item = items[pos];
  const block = item && item.kind !== 'run' ? (w?.blocks[item.blockIndex] as StrengthBlock) : null;

  // Rest timer: buzz at 10 s and at the end.
  useEffect(() => {
    if (!rest) return;
    const left = Math.ceil((rest.until - now) / 1000);
    if (left === 10 && lastBeep.current !== 10) {
      lastBeep.current = 10;
      buzz('tick');
    }
    if (left <= 0) {
      lastBeep.current = -1;
      buzz('double');
      speak(tr('יאללה, סט הבא', 'Next set'), locale);
      setRest(null);
    }
  }, [now, rest, tr, locale]);

  // Timed blocks: EMOM beeps every minute; AMRAP and the For Time cap end on time.
  useEffect(() => {
    if (!clock?.running || !item || item.kind !== 'timed') return;
    const elapsed = Math.floor((now - clock.start) / 1000);
    if (item.format === 'emom' && elapsed > 0 && elapsed % 60 === 0 && lastBeep.current !== elapsed) {
      lastBeep.current = elapsed;
      buzz('long');
      speak(tr(`דקה ${elapsed / 60 + 1}`, `Minute ${elapsed / 60 + 1}`), locale);
    }
    if (elapsed >= item.durationSec) {
      buzz('triple');
      speak(tr('הזמן נגמר', 'Time'), locale);
      setClock({ ...clock, running: false });
      setTimed((t) => ({ ...t, [pos]: { ...t[pos], seconds: item.durationSec } }));
    }
  }, [now, clock, item, pos, tr, locale]);

  const prefill = useMemo(() => {
    if (!item || item.kind !== 'set' || !block) return null;
    const ex = block.exercises[item.exerciseIndex];
    const prev = last[ex.exerciseId]?.find((l) => l.set_index === item.setIndex) ?? last[ex.exerciseId]?.[0];
    return {
      reps: String(item.spec.reps ?? prev?.reps ?? ''),
      weight: String(item.spec.weightKg ?? prev?.weight_kg ?? ''),
      seconds: String(item.spec.seconds ?? ''),
      done: true,
    } as Logged;
  }, [item, block, last]);

  if (error) return <Screen><ErrorText error={error} /></Screen>;
  if (!w || !items.length) return <Loading />;

  const finish = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const sets = items.flatMap((it, i) => {
        if (it.kind !== 'set') return [];
        const l = log[i];
        if (!l) return [];
        const b = w.blocks[it.blockIndex] as StrengthBlock;
        const ex = b.exercises[it.exerciseIndex];
        return [
          {
            blockIndex: it.blockIndex,
            exerciseIndex: it.exerciseIndex,
            setIndex: it.setIndex,
            exerciseId: ex.exerciseId,
            planned: it.spec as Record<string, unknown>,
            reps: l.reps ? Number(l.reps) : null,
            weightKg: l.weight ? Number(l.weight.replace(',', '.')) : null,
            seconds: l.seconds ? Number(l.seconds) : null,
            done: l.done,
          },
        ];
      });
      const timedResults = items.flatMap((it, i) =>
        it.kind === 'timed'
          ? [
              {
                blockIndex: it.blockIndex,
                rounds: timed[i]?.rounds ? Number(timed[i].rounds) : undefined,
                reps: timed[i]?.reps ? Number(timed[i].reps) : undefined,
                seconds: timed[i]?.seconds,
              },
            ]
          : [],
      );
      const completedId = await saveStrength(
        { planned: w, startedAt: startedAt.current, endedAt: Date.now(), sets, timed: timedResults },
        profile.id,
        locale,
        exercises,
      );
      router.replace(`/finish/${completedId}`);
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  };

  const advance = () => {
    lastBeep.current = -1;
    setClock(null);
    if (pos + 1 >= items.length) finish();
    else setPos(pos + 1);
  };

  const confirmSet = (l: Logged) => {
    setLog((x) => ({ ...x, [pos]: l }));
    const restSec = item?.kind === 'set' ? item.restAfterSec : 0;
    if (restSec > 0 && pos + 1 < items.length) setRest({ until: Date.now() + restSec * 1000, total: restSec });
    advance();
  };

  // ---------------------------------------------------------------- rest
  if (rest) {
    const left = Math.max(0, Math.ceil((rest.until - now) / 1000));
    const nextItem = items[pos];
    return (
      <Screen scroll={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
          <T kind="h2">{tr('מנוחה', 'Rest')}</T>
          <Text style={st.huge}>{formatClock(left)}</Text>
          <View style={st.bar}>
            <View style={[st.barFill, { width: `${100 - (left / rest.total) * 100}%` }]} />
          </View>
          {nextItem ? <T kind="muted">{tr('הבא:', 'Next:')} {describeItem(nextItem)}</T> : null}
          <Row>
            <Button kind="secondary" title="+15″" onPress={() => setRest({ until: rest.until + 15_000, total: rest.total + 15 })} />
            <Button title={tr('דלג על המנוחה', 'Skip rest')} onPress={() => setRest(null)} />
          </Row>
        </View>
      </Screen>
    );
  }

  function describeItem(it: Item): string {
    if (it.kind === 'run') return it.text;
    const b = w!.blocks[it.blockIndex] as StrengthBlock;
    if (it.kind === 'timed') return `${formatName(it.format, locale)} · ${Math.round(it.durationSec / 60)} ${tr("דק'", 'min')}`;
    return `${exerciseName(exercises.get(b.exercises[it.exerciseIndex].exerciseId), locale)} · ${describeSet(it.spec, locale)}`;
  }

  const progress = `${pos + 1}/${items.length}`;

  // ------------------------------------------------------------- run block
  if (item.kind === 'run') {
    const elapsed = clock ? Math.floor((now - clock.start) / 1000) : 0;
    return (
      <Screen>
        <T kind="small">{progress}</T>
        <T kind="title">{tr('ריצה', 'Run')}</T>
        <Card>
          <T kind="h2">{item.text}</T>
        </Card>
        <Text style={[st.huge, { textAlign: 'center' }]}>{formatClock(elapsed)}</Text>
        {!clock ? (
          <Button big title={tr('התחל', 'Start')} onPress={() => setClock({ start: Date.now(), running: true })} />
        ) : (
          <Button big title={tr('סיימתי ›', 'Done ›')} onPress={advance} />
        )}
      </Screen>
    );
  }

  // ----------------------------------------------------------- timed block
  if (item.kind === 'timed' && block) {
    const elapsed = clock ? Math.floor((now - clock.start) / 1000) : 0;
    const shown = item.format === 'fortime' ? elapsed : Math.max(0, item.durationSec - elapsed);
    const res = timed[pos] ?? {};
    return (
      <Screen>
        <T kind="small">{progress}</T>
        <T kind="title">
          {formatName(item.format, locale)} · {Math.round(item.durationSec / 60)} {tr("דק'", 'min')}
        </T>
        {item.format === 'emom' && clock?.running ? (
          <T kind="h2" style={{ color: colors.accent }}>{tr(`דקה ${Math.floor(elapsed / 60) + 1}`, `Minute ${Math.floor(elapsed / 60) + 1}`)}</T>
        ) : null}
        <Text style={[st.huge, { textAlign: 'center' }]}>{formatClock(shown)}</Text>
        {block.exercises.map((ex, i) => (
          <Pressable key={i} onPress={() => router.push(`/exercise/${ex.exerciseId}`)}>
            <Card>
              <T style={{ fontWeight: '700' }}>{exerciseName(exercises.get(ex.exerciseId), locale, ex.exerciseId)}</T>
              <T kind="muted">{describeSet(ex.sets[0] ?? {}, locale)}</T>
            </Card>
          </Pressable>
        ))}
        {!clock ? (
          <Button big title={tr('התחל שעון', 'Start clock')} onPress={() => setClock({ start: Date.now(), running: true })} />
        ) : clock.running ? (
          <Button
            big
            title={item.format === 'fortime' ? tr('סיימתי!', 'Done!') : tr('עצור', 'Stop')}
            onPress={() => {
              setClock({ ...clock, running: false });
              setTimed((t) => ({ ...t, [pos]: { ...t[pos], seconds: elapsed } }));
            }}
          />
        ) : (
          <>
            {item.format === 'amrap' ? (
              <Row>
                <Field label={tr('סבבים מלאים', 'Full rounds')} keyboardType="number-pad" value={res.rounds ?? ''} onChangeText={(v) => setTimed((t) => ({ ...t, [pos]: { ...t[pos], rounds: v } }))} />
                <Field label={tr('חזרות נוספות', 'Extra reps')} keyboardType="number-pad" value={res.reps ?? ''} onChangeText={(v) => setTimed((t) => ({ ...t, [pos]: { ...t[pos], reps: v } }))} />
              </Row>
            ) : null}
            {item.format === 'fortime' ? <T kind="h2">{tr(`הזמן שלך: ${formatClock(res.seconds ?? 0)}`, `Your time: ${formatClock(res.seconds ?? 0)}`)}</T> : null}
            <Button big title={tr('המשך ›', 'Continue ›')} onPress={advance} loading={saving} />
          </>
        )}
      </Screen>
    );
  }

  // ------------------------------------------------------------------ set
  if (item.kind !== 'set' || !block) return <Loading />;
  const ex = block.exercises[item.exerciseIndex];
  const info = exercises.get(ex.exerciseId);
  const current = log[pos] ?? prefill!;
  const setLabel =
    item.round && item.rounds
      ? tr(`סבב ${item.round} מתוך ${item.rounds}`, `Round ${item.round} of ${item.rounds}`)
      : tr(`סט ${item.setIndex + 1} מתוך ${ex.sets.length}`, `Set ${item.setIndex + 1} of ${ex.sets.length}`);
  const prev = last[ex.exerciseId]?.find((l) => l.set_index === item.setIndex);
  const update = (patch: Partial<Logged>) => setLog((x) => ({ ...x, [pos]: { ...current, ...patch } }));

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T kind="small">{progress}</T>
        {block.format !== 'straight' ? <T kind="small">{formatName(block.format, locale)}</T> : null}
      </Row>
      <T kind="title">{exerciseName(info, locale, ex.exerciseId)}</T>
      <ExerciseVideo exercise={info} />
      {(locale === 'he' ? info?.tips_he : info?.tips_en)?.length ? (
        <Card>
          {(locale === 'he' ? info!.tips_he : info!.tips_en).map((tip, i) => (
            <T key={i} kind="muted">• {tip}</T>
          ))}
        </Card>
      ) : null}
      <Card>
        <T kind="h2">{setLabel}</T>
        <T kind="muted">
          {tr('מתוכנן:', 'Planned:')} {describeSet(item.spec as SetSpec, locale)}
          {ex.rir != null ? ` · RIR ${ex.rir}` : ''}
          {ex.rpe != null ? ` · RPE ${ex.rpe}` : ''}
          {ex.tempo ? ` · ${tr('טמפו', 'tempo')} ${ex.tempo}` : ''}
        </T>
        {ex.note ? <T kind="small">{ex.note}</T> : null}
        {prev ? (
          <T kind="small">
            {tr('בפעם הקודמת:', 'Last time:')} {prev.seconds ? `${prev.seconds}″` : prev.reps}
            {prev.weight_kg ? ` × ${prev.weight_kg}` : ''}
          </T>
        ) : null}
        <Row>
          {item.spec.seconds ? (
            <Field label={tr('שניות', 'Seconds')} keyboardType="number-pad" value={current.seconds} onChangeText={(v) => update({ seconds: v })} />
          ) : (
            <Field label={tr('חזרות', 'Reps')} keyboardType="number-pad" value={current.reps} onChangeText={(v) => update({ reps: v })} />
          )}
          {!item.spec.bodyweight || current.weight ? (
            <Field label={tr('משקל (ק"ג)', 'Weight (kg)')} keyboardType="decimal-pad" value={current.weight} onChangeText={(v) => update({ weight: v })} />
          ) : null}
        </Row>
      </Card>
      <Button big title={tr('✓ סיימתי את הסט', '✓ Set done')} onPress={() => confirmSet({ ...current, done: true })} loading={saving} />
      <Row>
        <Button style={{ flex: 1 }} kind="ghost" title={tr('דלג', 'Skip')} onPress={() => confirmSet({ ...current, done: false })} />
        {pos > 0 ? <Button style={{ flex: 1 }} kind="ghost" title={tr('‹ חזרה', '‹ Back')} onPress={() => setPos(pos - 1)} /> : null}
      </Row>
      <Button
        kind="ghost"
        title={tr('סיים את האימון עכשיו', 'Finish workout now')}
        onPress={() => {
          if (Platform.OS !== 'web' || window.confirm(tr('לסיים ולשמור?', 'Finish and save?'))) finish();
        }}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  huge: { color: colors.text, fontSize: 80, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bar: { width: '80%', height: 10, backgroundColor: colors.cardRaised, borderRadius: radius.sm, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.accent },
});
