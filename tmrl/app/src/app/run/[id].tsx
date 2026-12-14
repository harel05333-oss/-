import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ErrorText, Field, Loading, Row, T } from '../../components/ui';
import { stepColor } from '../../components/workout-view';
import { cueFor } from '../../core/cues';
import { RunEngine, type EngineEvent } from '../../core/engine';
import { estimateTotals, expandRun, STEP_NAMES, describeDuration } from '../../core/expand';
import { describeEffort } from '../../core/rpe';
import { formatClock, formatDistance, formatPace } from '../../core/format';
import { loadZones, must, type PlannedWorkout } from '../../lib/db';
import { useLocale, useTr } from '../../lib/i18n';
import { play, setVoice } from '../../lib/run/feedback';
import { onSamples, startTracking, stopTracking } from '../../lib/run/location';
import { draftFromEngine, saveRun, storeDraft } from '../../lib/run/save';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, radius, space } from '../../lib/theme';

type Phase = 'loading' | 'ready' | 'running' | 'treadmill-distance' | 'saving';

export default function RunScreen() {
  useKeepAwake();
  const { id, treadmill: tm } = useLocalSearchParams<{ id: string; treadmill?: string }>();
  const treadmill = tm === '1';
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();

  const [planned, setPlanned] = useState<PlannedWorkout | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [permission, setPermission] = useState<string | null>(null);
  const [voice, setVoiceState] = useState(true);
  const [, setFrame] = useState(0);
  const [tmKm, setTmKm] = useState('');
  const [error, setError] = useState<unknown>(null);
  const engine = useRef<RunEngine | null>(null);
  const lastDraft = useRef(0);

  const handle = useCallback(
    (events: EngineEvent[]) => {
      for (const ev of events) play(cueFor(ev, locale), locale);
      if (events.some((e) => e.type === 'finished')) setPhase(treadmill ? 'treadmill-distance' : 'saving');
    },
    [locale, treadmill],
  );

  // Load the workout and warm up the GPS.
  useEffect(() => {
    let alive = true;
    (async () => {
      const w = (await must(supabase.from('planned_workouts').select('*').eq('id', id).single())) as PlannedWorkout;
      const { zones } = await loadZones(w.athlete_id);
      if (!alive) return;
      setPlanned(w);
      engine.current = new RunEngine(expandRun(w.blocks, zones), { treadmill });
      if (!treadmill) {
        const res = await startTracking(tr('TMRL מקליט את הריצה', 'TMRL is recording your run'), w.title);
        if (res === 'denied') setPermission(tr('צריך הרשאת מיקום כדי למדוד את הריצה.', 'Location permission is needed to measure the run.'));
        else if (res === 'no-background')
          setPermission(tr('כדי שהריצה תימדד גם במסך נעול, אשר מיקום "תמיד" בהגדרות.', 'To keep measuring with the screen locked, allow location "Always" in Settings.'));
      }
      setPhase('ready');
    })().catch(setError);
    return () => {
      alive = false;
      stopTracking();
    };
  }, [id, treadmill, tr]);

  // GPS samples: before the start they only show signal quality.
  useEffect(() => {
    onSamples((samples) => {
      const e = engine.current;
      if (!e) return;
      const last = samples[samples.length - 1];
      if (last?.accuracy != null) setAccuracy(last.accuracy);
      if (!e.started) return;
      for (const s of samples) handle([...e.addSample(s), ...e.tick(s.t)]);
      setFrame((f) => f + 1);
    });
    return () => onSamples(null);
  }, [handle]);

  // The clock: ends time steps, counts down, saves a draft every 10 s.
  useEffect(() => {
    if (phase !== 'running') return;
    const timer = setInterval(() => {
      const e = engine.current;
      if (!e) return;
      const now = Date.now();
      handle(e.tick(now));
      if (now - lastDraft.current > 10_000 && planned) {
        lastDraft.current = now;
        storeDraft(draftFromEngine(e, planned, planned.title, now));
      }
      setFrame((f) => f + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, handle, planned]);

  const save = useCallback(
    async (distanceOverride?: number) => {
      const e = engine.current;
      if (!e || !planned || !profile) return;
      setPhase('saving');
      await stopTracking();
      try {
        const draft = draftFromEngine(e, planned, planned.title);
        await storeDraft(draft);
        const completedId = await saveRun(draft, profile.id, locale, {
          distanceOverride,
          coachNote: undefined,
        });
        router.replace(`/finish/${completedId}`);
      } catch (err) {
        setError(err);
        setPhase(treadmill ? 'treadmill-distance' : 'saving');
      }
    },
    [planned, profile, locale, treadmill],
  );

  useEffect(() => {
    if (phase === 'saving' && engine.current?.finished && !error) save();
  }, [phase, save, error]);

  const confirmFinish = useCallback(() => {
    const finish = () => {
      const e = engine.current;
      if (!e) return;
      handle(e.finish(Date.now()));
    };
    const quit = () => {
      stopTracking();
      router.back();
    };
    const e = engine.current;
    if (!e?.started) {
      quit();
      return true;
    }
    if (Platform.OS === 'web') {
      if (window.confirm(tr('לסיים את האימון?', 'Finish the workout?'))) finish();
      return true;
    }
    Alert.alert(tr('לסיים את האימון?', 'Finish the workout?'), tr('מה שעשית עד עכשיו יישמר.', 'What you did so far will be saved.'), [
      { text: tr('המשך לרוץ', 'Keep going'), style: 'cancel' },
      { text: tr('סיים ושמור', 'Finish and save'), onPress: finish },
    ]);
    return true;
  }, [handle, tr]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', confirmFinish);
    return () => sub.remove();
  }, [confirmFinish]);

  if (error && phase !== 'treadmill-distance') {
    return (
      <SafeAreaView style={s.root}>
        <ErrorText error={error} />
        <Button title={tr('נסה לשמור שוב', 'Try saving again')} onPress={() => { setError(null); save(); }} />
        <Button kind="ghost" title={tr('חזרה', 'Back')} onPress={() => router.back()} />
      </SafeAreaView>
    );
  }
  const e = engine.current;
  if (phase === 'loading' || !e || !planned) return <Loading />;

  if (phase === 'saving') {
    return (
      <SafeAreaView style={[s.root, { justifyContent: 'center' }]}>
        <T kind="title" style={{ textAlign: 'center' }}>{tr('שומר…', 'Saving…')}</T>
        <Loading />
      </SafeAreaView>
    );
  }

  if (phase === 'treadmill-distance') {
    return (
      <SafeAreaView style={[s.root, { gap: space.lg, justifyContent: 'center' }]}>
        <T kind="title">{tr('כמה הליכון הראה?', 'What did the treadmill show?')}</T>
        <T kind="muted">{tr('הקלד את המרחק מהמסך של ההליכון, בקילומטרים.', 'Type the distance from the treadmill screen, in km.')}</T>
        <Field value={tmKm} onChangeText={setTmKm} keyboardType="decimal-pad" placeholder="8.2" />
        <Button big title={tr('שמור', 'Save')} disabled={!(Number(tmKm.replace(',', '.')) > 0)} onPress={() => save(Number(tmKm.replace(',', '.')) * 1000)} />
        <ErrorText error={error} />
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------- ready
  if (phase === 'ready') {
    const totals = estimateTotals(e.steps);
    const gpsOk = treadmill || (accuracy !== null && accuracy <= 20);
    return (
      <SafeAreaView style={[s.root, { gap: space.lg }]}>
        <T kind="title">{planned.title}</T>
        <T kind="muted">
          {e.steps.length} {tr('צעדים', 'steps')} · {formatDistance(totals.meters, locale)} · ~{formatClock(totals.seconds)}
        </T>
        {treadmill ? (
          <T kind="muted">{tr('מצב הליכון: האימון מתנהל לפי זמן, לפי הקצב שבתוכנית.', 'Treadmill mode: steps run on time, at the planned pace.')}</T>
        ) : (
          <Row>
            <View style={[s.dot, { backgroundColor: gpsOk ? colors.good : accuracy === null ? colors.textFaint : colors.warn }]} />
            <T>
              {accuracy === null
                ? tr('מחפש GPS…', 'Looking for GPS…')
                : gpsOk
                  ? tr('GPS מוכן', 'GPS ready')
                  : tr(`GPS חלש (${Math.round(accuracy)} מ')`, `Weak GPS (${Math.round(accuracy)} m)`)}
            </T>
          </Row>
        )}
        {permission ? <T style={{ color: colors.warn }}>{permission}</T> : null}
        <View style={{ flex: 1 }} />
        <Button
          big
          title={tr('התחל', 'Start')}
          onPress={() => {
            setPhase('running');
            handle(e.start(Date.now()));
          }}
        />
        {!gpsOk ? <T kind="small" style={{ textAlign: 'center' }}>{tr('אפשר להתחיל גם בלי GPS טוב, אבל עדיף לחכות כמה שניות.', 'You can start now, but waiting a few seconds gives better GPS.')}</T> : null}
        <Button kind="ghost" title={tr('ביטול', 'Cancel')} onPress={confirmFinish} />
      </SafeAreaView>
    );
  }

  // -------------------------------------------------------------- running
  const now = Date.now();
  const step = e.current;
  const next = e.steps[e.stepIndex + 1];
  const left = e.remaining(now);
  const pace = e.currentPace();
  const color = step ? stepColor(step.kind) : colors.accent;
  const inRange = step?.pace && pace ? pace >= step.pace.fast && pace <= step.pace.slow : null;
  const stepTitle = step
    ? `${STEP_NAMES[locale][step.kind]}${step.rep ? ` ${step.rep.n}/${step.rep.of}` : ''}`
    : tr('סיום', 'Done');

  return (
    <SafeAreaView style={[s.root, { padding: 0 }]}>
      <View style={[s.band, { backgroundColor: color }]}>
        <Text style={s.bandText}>{stepTitle}</Text>
        <Text style={s.bandSub}>
          {tr(`צעד ${e.stepIndex + 1} מתוך ${e.steps.length}`, `Step ${e.stepIndex + 1} of ${e.steps.length}`)}
        </Text>
      </View>

      <View style={{ padding: space.lg, gap: space.md, flex: 1 }}>
        <View style={{ alignItems: 'center' }}>
          <Text style={s.huge}>
            {left?.meters !== undefined
              ? formatDistance(left.meters, locale)
              : left?.seconds !== undefined
                ? formatClock(left.seconds)
                : formatClock(e.stepElapsed(now))}
          </Text>
          <T kind="muted">
            {left === null ? tr('לחץ "הבא" כשתסיים', 'Press Next when done') : tr('נשאר בצעד', 'left in this step')}
          </T>
        </View>

        {step?.pace ? (
          <View style={[s.target, { borderColor: color }]}>
            <T kind="small">{tr('יעד', 'Target')}</T>
            <T kind="h2">
              {formatPace(step.pace.fast)}–{formatPace(step.pace.slow)} {tr('לק"מ', '/km')}
              {step.zone ? ` · Z${step.zone}` : ''}
            </T>
            {step.rpe ? <T kind="small">{describeEffort(step.rpe, locale)}</T> : null}
          </View>
        ) : step?.rpe ? (
          <View style={[s.target, { borderColor: color }]}>
            <T kind="small">{tr('יעד מאמץ', 'Effort target')}</T>
            <T kind="h2">{describeEffort(step.rpe, locale)}</T>
          </View>
        ) : null}

        {!treadmill ? (
          <View style={{ alignItems: 'center' }}>
            <Text style={[s.pace, { color: inRange === null ? colors.text : inRange ? colors.good : colors.warn }]}>{formatPace(pace)}</Text>
            <T kind="small">{tr('קצב עכשיו', 'Current pace')}</T>
          </View>
        ) : null}

        <Row style={{ justifyContent: 'space-around' }}>
          <View style={{ alignItems: 'center' }}>
            <T kind="h2">{formatClock(e.activeSec(now))}</T>
            <T kind="small">{tr('זמן', 'Time')}</T>
          </View>
          {!treadmill ? (
            <View style={{ alignItems: 'center' }}>
              <T kind="h2">{formatDistance(e.distance, locale)}</T>
              <T kind="small">{tr('מרחק', 'Distance')}</T>
            </View>
          ) : null}
          {!treadmill ? (
            <View style={{ alignItems: 'center' }}>
              <T kind="h2">{formatPace(e.stepAveragePace(now))}</T>
              <T kind="small">{tr('ממוצע בצעד', 'Step avg')}</T>
            </View>
          ) : null}
        </Row>

        {step?.note ? <T kind="muted" style={{ textAlign: 'center' }}>{step.note}</T> : null}
        <View style={{ flex: 1 }} />
        {next ? (
          <T kind="muted" style={{ textAlign: 'center' }}>
            {tr('הבא:', 'Next:')} {STEP_NAMES[locale][next.kind]} · {describeDuration(next.duration, locale)}
            {next.pace ? ` · ${formatPace(next.pace.fast)}–${formatPace(next.pace.slow)}` : ''}
          </T>
        ) : (
          <T kind="muted" style={{ textAlign: 'center' }}>{tr('הצעד האחרון', 'Last step')}</T>
        )}
        {!e.running ? <T kind="h2" style={{ textAlign: 'center', color: colors.warn }}>{tr('בהשהיה', 'Paused')}</T> : null}
      </View>

      <View style={s.controls}>
        <Pressable
          style={[s.ctrl, { backgroundColor: colors.cardRaised }]}
          onPress={() => {
            if (e.running) e.pause(Date.now());
            else e.resume(Date.now());
            setFrame((f) => f + 1);
          }}
        >
          <Text style={s.ctrlText}>{e.running ? tr('השהה', 'Pause') : tr('המשך', 'Resume')}</Text>
        </Pressable>
        <Pressable style={[s.ctrl, { backgroundColor: colors.accent, flex: 1.4 }]} onPress={() => handle(e.lap(Date.now()))}>
          <Text style={s.ctrlText}>{tr('הבא ›', 'Next ›')}</Text>
        </Pressable>
        <Pressable style={[s.ctrl, { backgroundColor: colors.bad }]} onPress={confirmFinish}>
          <Text style={s.ctrlText}>{tr('סיום', 'Finish')}</Text>
        </Pressable>
      </View>
      <Pressable
        onPress={() => {
          setVoice(!voice);
          setVoiceState(!voice);
        }}
        style={{ alignItems: 'center', paddingBottom: space.sm }}
      >
        <T kind="small">{voice ? tr('🔊 קול פועל', '🔊 Voice on') : tr('🔇 קול כבוי', '🔇 Voice off')}</T>
      </Pressable>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: space.lg },
  band: { paddingVertical: space.md, paddingHorizontal: space.lg },
  bandText: { color: '#000', fontSize: 30, fontWeight: '900' },
  bandSub: { color: 'rgba(0,0,0,0.7)', fontSize: 14, fontWeight: '700' },
  huge: { color: colors.text, fontSize: 72, fontWeight: '900', fontVariant: ['tabular-nums'] },
  pace: { fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] },
  target: { borderWidth: 2, borderRadius: radius.md, padding: space.md, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
  controls: { flexDirection: 'row', gap: space.sm, padding: space.md },
  ctrl: { flex: 1, minHeight: 72, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  ctrlText: { color: colors.text, fontSize: 20, fontWeight: '800' },
});
