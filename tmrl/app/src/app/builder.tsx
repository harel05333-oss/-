import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Alert, Switch, View } from 'react-native';
import { cloneNode, ItemControls, LadderForm, list, nextRung, NumInput, RunNodeEditor, StrengthBlockEditor } from '../components/builder-parts';
import { sportLabel } from '../components/bits';
import { Button, Card, Choice, ErrorText, Field, Loading, Row, Screen, T } from '../components/ui';
import { formatName } from '../components/workout-view';
import { formatClock, formatDistance } from '../core/format';
import { step, uid } from '../core/starters';
import type { AthleteZones, Block, Exercise, StrengthBlock, Workout, WorkoutCategory } from '../core/types';
import { WORKOUT_CATEGORIES } from '../lib/categories';
import { loadExercises, loadZones, must, parseRange, type PlannedWorkout, type Template } from '../lib/db';
import { shortDate, useLocale, useTr } from '../lib/i18n';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';
import { colors, space } from '../lib/theme';
import { sportOf, workoutRow } from '../lib/workouts';

function blank(sport: 'run' | 'strength'): Workout {
  if (sport === 'strength') {
    return {
      title: '',
      sport,
      category: 'strength',
      targetRpe: { min: 6, max: 8 },
      blocks: [{ type: 'strength', id: uid(), format: 'straight', exercises: [] }],
    };
  }
  return {
    title: '',
    sport,
    category: 'intervals',
    targetRpe: { min: 6, max: 7 },
    blocks: [
      step('warmup', { kind: 'time', seconds: 900 }, { kind: 'zone', zone: 1 }),
      step('cooldown', { kind: 'time', seconds: 600 }, { kind: 'zone', zone: 1 }),
    ],
  };
}

function fromRow(r: Template | PlannedWorkout): Workout {
  return {
    title: r.title,
    sport: r.sport,
    category: r.category,
    description: r.description ?? undefined,
    blocks: r.blocks,
    targetRpe: parseRange(r.target_rpe) ?? undefined,
  };
}

function confirm(message: string, ok: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(message)) ok();
    return;
  }
  Alert.alert(message, undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'OK', style: 'destructive', onPress: ok }]);
}

/**
 * The workout builder.
 *   ?template=<id>            edit a library template
 *   ?sport=run|strength       new library template
 *   ?planned=<id>             edit a workout on an athlete's calendar
 *   ?athlete=<id>&day=<date>  new workout on that day (start blank or from a template)
 */
export default function Builder() {
  const p = useLocalSearchParams<{ template?: string; sport?: 'run' | 'strength'; planned?: string; athlete?: string; day?: string }>();
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [w, setW] = useState<Workout | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(p.template ?? null);
  const [athleteId, setAthleteId] = useState<string | null>(p.athlete ?? null);
  const [day, setDay] = useState<string | null>(p.day ?? null);
  const [coachNote, setCoachNote] = useState('');
  const [alsoTemplate, setAlsoTemplate] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [zones, setZones] = useState<AthleteZones | null>(null);
  const [athleteName, setAthleteName] = useState('');
  const [exercises, setExercises] = useState<Map<string, Exercise>>(new Map());
  const [ladder, setLadder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const onCalendar = Boolean(p.planned || p.athlete);

  useEffect(() => {
    (async () => {
      setExercises(await loadExercises());
      let athlete = p.athlete ?? null;
      if (p.template) {
        setW(fromRow((await must(supabase.from('workout_templates').select('*').eq('id', p.template).single())) as Template));
      } else if (p.planned) {
        const row = (await must(supabase.from('planned_workouts').select('*').eq('id', p.planned).single())) as PlannedWorkout;
        setW(fromRow(row));
        setCoachNote(row.coach_note ?? '');
        setTemplateId(row.template_id);
        setDay(row.day);
        setAthleteId(row.athlete_id);
        athlete = row.athlete_id;
      } else if (p.athlete) {
        setTemplates((await must(supabase.from('workout_templates').select('*').order('category').order('title'))) as Template[]);
      } else {
        setW(blank(p.sport === 'strength' ? 'strength' : 'run'));
      }
      if (athlete) {
        setZones((await loadZones(athlete)).zones);
        const { data } = await supabase.from('profiles').select('full_name').eq('id', athlete).maybeSingle();
        setAthleteName(data?.full_name ?? '');
      }
    })().catch(setError);
  }, [p.template, p.planned, p.athlete, p.sport]);

  const row = useMemo(() => (w ? workoutRow({ ...w, sport: sportOf(w) }, zones) : null), [w, zones]);

  // New calendar workout: choose where to start.
  if (!w) {
    if (error) return <Screen><ErrorText error={error} /></Screen>;
    if (!p.athlete || p.planned) return <Loading />;
    return (
      <Screen>
        <T kind="h2">{tr(`אימון חדש ל${athleteName || 'מתאמן'} · ${day ? shortDate(day) : ''}`, `New workout for ${athleteName || 'athlete'} · ${day ? shortDate(day) : ''}`)}</T>
        <Row>
          <Button style={{ flex: 1 }} title={tr('ריצה חדשה', 'New run')} onPress={() => setW(blank('run'))} />
          <Button style={{ flex: 1 }} title={tr('כוח חדש', 'New strength')} onPress={() => setW(blank('strength'))} />
        </Row>
        {templates.length ? <T kind="muted">{tr('או התחל מתבנית:', 'Or start from a template:')}</T> : null}
        {templates.map((t) => (
          <Card
            key={t.id}
            onPress={() => {
              setTemplateId(t.id);
              // Fresh ids so this copy is independent of the template.
              setW({ ...fromRow(t), blocks: t.blocks.map((b) => cloneNode(b)) });
            }}
          >
            <T style={{ fontWeight: '700' }}>{t.title}</T>
            <T kind="small">
              {[WORKOUT_CATEGORIES[t.category]?.[locale], sportLabel(t.sport, tr), t.est_meters ? formatDistance(t.est_meters, locale) : ''].filter(Boolean).join(' · ')}
            </T>
          </Card>
        ))}
      </Screen>
    );
  }

  const setBlocks = (blocks: Block[]) => setW({ ...w, blocks });
  const blocks = w.blocks;

  const validate = (): string | null => {
    if (!w.title.trim()) return tr('צריך שם לאימון', 'The workout needs a name');
    if (!blocks.length) return tr('האימון ריק', 'The workout is empty');
    for (const b of blocks) {
      if (b.type === 'strength' && b.exercises.some((e) => !e.exerciseId)) return tr('יש תרגיל שלא נבחר', 'An exercise is not picked');
    }
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      setError(new Error(problem));
      return;
    }
    if (!profile || !row) return;
    setSaving(true);
    setError(null);
    try {
      if (onCalendar) {
        let tid = templateId;
        if (alsoTemplate) {
          const t = (await must(
            supabase.from('workout_templates').insert({ coach_id: profile.id, ...workoutRow({ ...w, sport: sportOf(w) }, null) }).select('id').single(),
          )) as { id: string };
          tid = t.id;
        }
        const fields = { ...row, coach_note: coachNote.trim() || null, template_id: tid };
        if (p.planned) {
          await must(supabase.from('planned_workouts').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', p.planned).select('id').single());
        } else {
          const { count } = await supabase
            .from('planned_workouts')
            .select('id', { count: 'exact', head: true })
            .eq('athlete_id', athleteId!)
            .eq('day', day!);
          await must(supabase.from('planned_workouts').insert({ ...fields, athlete_id: athleteId, day, position: count ?? 0 }).select('id').single());
        }
      } else {
        const fields = { ...workoutRow({ ...w, sport: sportOf(w) }, null), updated_at: new Date().toISOString() };
        if (templateId) await must(supabase.from('workout_templates').update(fields).eq('id', templateId).select('id').single());
        else await must(supabase.from('workout_templates').insert({ ...fields, coach_id: profile.id }).select('id').single());
      }
      router.back();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const removeTemplate = () =>
    confirm(tr('למחוק את התבנית? אימונים שכבר שובצו לא ייפגעו.', 'Delete this template? Workouts already on calendars stay.'), async () => {
      try {
        await must(supabase.from('workout_templates').delete().eq('id', templateId!).select('id'));
        router.back();
      } catch (e) {
        setError(e);
      }
    });

  const addStrength = () => setBlocks([...blocks, { type: 'strength', id: uid(), format: 'straight', exercises: [] } as StrengthBlock]);
  // New run steps go before the cool-down, which is where coaches want them.
  const insertAt = () => {
    const last = blocks[blocks.length - 1];
    return last && last.type === 'step' && last.kind === 'cooldown' ? blocks.length - 1 : blocks.length;
  };
  const addRun = (nodes: Block[]) => {
    const i = insertAt();
    setBlocks([...blocks.slice(0, i), ...nodes, ...blocks.slice(i)]);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: p.planned || p.athlete ? athleteName || tr('אימון', 'Workout') : tr('תבנית', 'Template') }} />
      {onCalendar && day ? <T kind="muted">{shortDate(day)}{athleteName ? ` · ${athleteName}` : ''}</T> : null}
      <Field label={tr('שם האימון (זה השם שיופיע בסטראבה)', 'Workout name (shown on Strava)')} value={w.title} onChangeText={(title) => setW({ ...w, title })} maxLength={120} />
      <Choice<WorkoutCategory>
        options={(Object.keys(WORKOUT_CATEGORIES) as WorkoutCategory[]).map((c) => ({ value: c, label: WORKOUT_CATEGORIES[c][locale] }))}
        value={w.category}
        onChange={(category) => setW({ ...w, category })}
      />
      <Row>
        <T>{tr('RPE מצופה', 'Target RPE')}</T>
        <NumInput value={w.targetRpe?.min} onChange={(v) => setW({ ...w, targetRpe: v ? { min: Math.min(10, v), max: Math.max(Math.min(10, v), w.targetRpe?.max ?? v) } : undefined })} />
        <T>–</T>
        <NumInput value={w.targetRpe?.max} onChange={(v) => setW({ ...w, targetRpe: v ? { min: Math.min(w.targetRpe?.min ?? v, v), max: Math.min(10, v) } : undefined })} />
      </Row>
      <Field label={tr('תיאור (לא חובה)', 'Description (optional)')} value={w.description ?? ''} onChangeText={(description) => setW({ ...w, description })} multiline maxLength={2000} />
      {onCalendar ? (
        <Field label={tr('הערה אישית למתאמן', 'Personal note to the athlete')} value={coachNote} onChangeText={setCoachNote} multiline maxLength={1000} />
      ) : null}

      {blocks.map((b, i) => {
        const title =
          b.type === 'step'
            ? ''
            : b.type === 'repeat'
              ? tr('חזרות', 'Repeat')
              : b.type === 'progression'
                ? tr('מתגברת', 'Progression')
                : `${tr('כוח', 'Strength')} · ${formatName(b.format, locale)}`;
        return (
          <Card key={b.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T kind="small" style={{ fontWeight: '800', color: b.type === 'step' ? colors[b.kind] : colors.textMuted }}>
                {title}
              </T>
              <ItemControls
                onUp={i > 0 ? () => setBlocks(list.move(blocks, i, -1)) : undefined}
                onDown={i < blocks.length - 1 ? () => setBlocks(list.move(blocks, i, 1)) : undefined}
                onCopy={() => setBlocks(list.insert(blocks, i + 1, cloneNode(b)))}
                onDelete={() => setBlocks(list.remove(blocks, i))}
                extra={b.type === 'step' && b.kind === 'interval' && b.duration.kind !== 'open' ? { label: tr('+ שלב', '+ rung'), onPress: () => setBlocks(list.insert(blocks, i + 1, nextRung(b))) } : undefined}
              />
            </Row>
            {b.type === 'strength' ? (
              <StrengthBlockEditor value={b} exercises={exercises} onChange={(v) => setBlocks(list.set(blocks, i, v))} />
            ) : (
              <RunNodeEditor value={b} onChange={(v) => setBlocks(list.set(blocks, i, v))} />
            )}
          </Card>
        );
      })}

      {ladder ? (
        <LadderForm
          onCancel={() => setLadder(false)}
          onAdd={(nodes) => {
            addRun(nodes);
            setLadder(false);
          }}
        />
      ) : null}

      <T kind="small">{tr('הוספה:', 'Add:')}</T>
      <Row style={{ flexWrap: 'wrap' }}>
        <Button kind="secondary" title={tr('צעד', 'Step')} onPress={() => addRun([step('interval', { kind: 'distance', meters: 1000 }, { kind: 'zone', zone: 3 })])} />
        <Button
          kind="secondary"
          title={tr('חזרות', 'Repeat')}
          onPress={() =>
            addRun([
              {
                type: 'repeat',
                id: uid(),
                times: 6,
                children: [
                  step('interval', { kind: 'distance', meters: 400 }, { kind: 'zone', zone: 5 }),
                  step('recovery', { kind: 'distance', meters: 200 }, { kind: 'zone', zone: 1 }),
                ],
              },
            ])
          }
        />
        <Button kind="secondary" title={tr('סולם', 'Ladder')} onPress={() => setLadder(true)} />
        <Button
          kind="secondary"
          title={tr('מתגברת', 'Progression')}
          onPress={() => addRun([{ type: 'progression', id: uid(), totalMeters: 6000, segmentMeters: 1000, mode: 'zone', fromZone: 2, toZone: 4 }])}
        />
        <Button kind="secondary" title={tr('בלוק כוח', 'Strength block')} onPress={addStrength} />
      </Row>

      {row ? (
        <Card>
          <T kind="muted">
            {[
              sportLabel(sportOf(w), tr),
              row.est_meters ? formatDistance(row.est_meters, locale) : '',
              row.est_seconds ? `~${formatClock(row.est_seconds)}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </T>
          {onCalendar && !zones && w.blocks.some((b) => b.type !== 'strength') ? (
            <T kind="small" style={{ color: colors.warn }}>
              {tr('למתאמן עוד אין זונים, אז יעדי זון יוצגו בלי קצב.', 'This athlete has no zones yet, so zone targets show without a pace.')}
            </T>
          ) : null}
        </Card>
      ) : null}

      {onCalendar && !p.planned && !templateId ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ flex: 1 }}>{tr('לשמור גם בספריית האימונים', 'Also save to the library')}</T>
          <Switch value={alsoTemplate} onValueChange={setAlsoTemplate} />
        </Row>
      ) : null}
      <ErrorText error={error} />
      <Button title={tr('שמירה', 'Save')} onPress={save} loading={saving} big />
      {!onCalendar && templateId ? <Button kind="danger" title={tr('מחיקת תבנית', 'Delete template')} onPress={removeTemplate} /> : null}
      <View style={{ height: space.xxl }} />
    </Screen>
  );
}
