// Editors used by the workout builder. Every editor takes a value and an
// onChange that returns a new value: the builder keeps one immutable tree.
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { describeDuration, describeTarget, STEP_NAMES } from '../core/expand';
import { formatClock, parseClock } from '../core/format';
import { describeEffort, effortColor, type Effort } from '../core/rpe';
import { step, uid } from '../core/starters';
import type {
  Duration,
  Exercise,
  ProgressionBlock,
  RepeatBlock,
  RunNode,
  RunStep,
  SetSpec,
  StepKind,
  StrengthBlock,
  StrengthExercise,
  StrengthFormat,
  Target,
  Zone,
} from '../core/types';
import { CATEGORY_NAMES, EXERCISE_CATEGORIES, filterExercises } from '../lib/categories';
import { exerciseName } from '../lib/db';
import { useLocale, useTr } from '../lib/i18n';
import { colors, radius, space } from '../lib/theme';
import { Button, Chip, Choice, Field, Row, T, styles } from './ui';
import { formatName, stepColor } from './workout-view';

// ------------------------------------------------------------------ inputs

/**
 * A number field that keeps what the coach is typing ("4:" on the way to "4:10")
 * and reports a value only when it reads. kind 'clock' takes minutes or m:ss.
 */
export function NumInput({
  label,
  value,
  onChange,
  kind = 'int',
  placeholder,
  width = 72,
}: {
  label?: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  kind?: 'int' | 'dec' | 'clock';
  placeholder?: string;
  width?: number;
}) {
  const show = (v: number | undefined) => (v == null ? '' : kind === 'clock' ? formatClock(v) : String(v));
  const [text, setText] = useState(show(value));
  const parse = (t: string): number | undefined => {
    if (!t.trim()) return undefined;
    if (kind === 'clock') return parseClock(t) ?? undefined;
    const n = Number(t.replace(',', '.'));
    if (!isFinite(n) || n < 0) return undefined;
    return kind === 'int' ? Math.round(n) : n;
  };
  useEffect(() => {
    if (parse(text) !== value) setText(show(value));
    // Only follow changes that come from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <View style={{ width }}>
      {label ? <T kind="small">{label}</T> : null}
      <Field
        value={text}
        placeholder={placeholder}
        keyboardType={kind === 'clock' ? 'numbers-and-punctuation' : 'decimal-pad'}
        onChangeText={(t) => {
          setText(t);
          const v = parse(t);
          if (v !== undefined || !t.trim()) onChange(v);
        }}
        style={{ textAlign: 'center', paddingHorizontal: 4 }}
      />
    </View>
  );
}

/** Up, down, copy and delete for an item in a list. */
export function ItemControls({
  onUp,
  onDown,
  onCopy,
  onDelete,
  extra,
}: {
  onUp?: () => void;
  onDown?: () => void;
  onCopy?: () => void;
  onDelete: () => void;
  extra?: { label: string; onPress: () => void };
}) {
  const btn = (label: string, onPress?: () => void, color: string = colors.textMuted) => (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      style={{ paddingHorizontal: 8, paddingVertical: 4, opacity: onPress ? 1 : 0.25, borderRadius: radius.sm, backgroundColor: colors.bg }}
    >
      <T style={{ color, fontWeight: '700' }}>{label}</T>
    </Pressable>
  );
  return (
    <Row gap={4}>
      {extra ? btn(extra.label, extra.onPress, colors.accent) : null}
      {btn('↑', onUp)}
      {btn('↓', onDown)}
      {onCopy ? btn('⧉', onCopy) : null}
      {btn('✕', onDelete, colors.bad)}
    </Row>
  );
}

/** Generic list helpers: each returns a new array. */
export const list = {
  set<T>(a: T[], i: number, v: T): T[] {
    return a.map((x, j) => (j === i ? v : x));
  },
  remove<T>(a: T[], i: number): T[] {
    return a.filter((_, j) => j !== i);
  },
  move<T>(a: T[], i: number, by: number): T[] {
    const j = i + by;
    if (j < 0 || j >= a.length) return a;
    const b = [...a];
    [b[i], b[j]] = [b[j], b[i]];
    return b;
  },
  insert<T>(a: T[], i: number, v: T): T[] {
    return [...a.slice(0, i), v, ...a.slice(i)];
  },
};

/** Deep copy with fresh ids, so a copied block can be edited on its own. */
export function cloneNode<N extends RunNode | StrengthBlock>(n: N): N {
  const c = JSON.parse(JSON.stringify(n)) as N;
  const renew = (x: RunNode | StrengthBlock) => {
    x.id = uid();
    if (x.type === 'repeat') x.children.forEach(renew);
  };
  renew(c);
  return c;
}

/** The ladder rung after this one: +200 m, or +1 min for time steps. */
export function nextRung(s: RunStep): RunStep {
  const d: Duration =
    s.duration.kind === 'distance'
      ? { kind: 'distance', meters: s.duration.meters + 200 }
      : s.duration.kind === 'time'
        ? { kind: 'time', seconds: s.duration.seconds + 60 }
        : s.duration;
  return { ...cloneNode(s), duration: d };
}

const ZONES: Zone[] = [1, 2, 3, 4, 5];

/**
 * The 1-10 effort scale as ten boxes. Tap one number for a single value,
 * a second number for a range (7 then 8 = RPE 7-8); tap the same number again to clear.
 */
export function RpePicker({
  value,
  onChange,
  single,
  label,
}: {
  value: Effort | undefined;
  onChange: (e: Effort | undefined) => void;
  single?: boolean;
  label?: string;
}) {
  const tr = useTr();
  const locale = useLocale();
  const tap = (n: number) => {
    if (!value) return onChange({ min: n, max: n });
    if (value.min === n && value.max === n) return onChange(undefined);
    if (single || value.min !== value.max) return onChange({ min: n, max: n });
    onChange({ min: Math.min(n, value.min), max: Math.max(n, value.max) });
  };
  return (
    <View style={{ gap: 4 }}>
      <T kind="small">{label ?? tr('מאמץ (RPE)', 'Effort (RPE)')}</T>
      <Row gap={4}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const on = value != null && n >= value.min && n <= value.max;
          return (
            <Pressable
              key={n}
              onPress={() => tap(n)}
              hitSlop={2}
              style={{
                flex: 1,
                maxWidth: 40,
                height: 34,
                borderRadius: radius.sm,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? effortColor(n) : colors.bg,
                borderWidth: 1,
                borderColor: on ? effortColor(n) : colors.border,
              }}
            >
              <T style={{ fontWeight: '800', color: on ? '#0a0c10' : colors.textMuted }}>{n}</T>
            </Pressable>
          );
        })}
      </Row>
      <T kind="small" style={{ color: value ? effortColor(value.max) : colors.textFaint }}>
        {value
          ? describeEffort(value, locale)
          : single
            ? tr('לא חובה. לחיצה על מספר.', 'Optional. Tap a number.')
            : tr('לא חובה. לחיצה על מספר, או על שניים לטווח.', 'Optional. Tap a number, or two for a range.')}
      </T>
    </View>
  );
}

// --------------------------------------------------------------- run step

/** A step shows as one line ("Interval · 400 m · Z5"); tap it to edit. */
export function StepEditor({ value, onChange }: { value: RunStep; onChange: (s: RunStep) => void }) {
  const tr = useTr();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const d = value.duration;
  const t = value.target;
  const setD = (duration: Duration) => onChange({ ...value, duration });
  const setT = (target: Target) => onChange({ ...value, target });
  const effort: Effort | undefined = t.kind === 'rpe' ? { min: t.min, max: t.max } : value.effort;
  const setEffort = (e: Effort | undefined) =>
    onChange({ ...value, effort: e, target: t.kind === 'rpe' ? { kind: 'none' } : t });
  const summary = [
    STEP_NAMES[locale][value.kind],
    describeDuration(d, locale),
    t.kind === 'none' || t.kind === 'rpe' ? '' : describeTarget(t, locale),
    effort ? describeEffort(effort, locale, false) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({ borderStartWidth: 4, borderStartColor: stepColor(value.kind), paddingStart: space.sm, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontWeight: '700', flex: 1 }}>{summary}</T>
          <T style={{ color: colors.accent }}>✎</T>
        </Row>
        {value.note ? <T kind="small">{value.note}</T> : null}
      </Pressable>
    );
  }

  return (
    <View style={{ gap: space.sm, borderStartWidth: 4, borderStartColor: stepColor(value.kind), paddingStart: space.sm }}>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button kind="ghost" title={tr('סיום ✓', 'Done ✓')} onPress={() => setOpen(false)} />
      </Row>
      <Choice<StepKind>
        options={(['warmup', 'interval', 'recovery', 'rest', 'cooldown'] as StepKind[]).map((k) => ({ value: k, label: STEP_NAMES[locale][k] }))}
        value={value.kind}
        onChange={(kind) => onChange({ ...value, kind })}
      />
      <Row style={styles.wrap}>
        <Choice<Duration['kind']>
          options={[
            { value: 'distance', label: tr('מרחק', 'Distance') },
            { value: 'time', label: tr('זמן', 'Time') },
            { value: 'open', label: tr('עד לחיצה', 'Until Lap') },
          ]}
          value={d.kind}
          onChange={(k) =>
            setD(k === 'distance' ? { kind: 'distance', meters: 400 } : k === 'time' ? { kind: 'time', seconds: 120 } : { kind: 'open' })
          }
        />
        {d.kind === 'distance' ? (
          <NumInput label={tr("מטרים", 'Meters')} value={d.meters} onChange={(v) => setD({ kind: 'distance', meters: v ?? 0 })} width={90} />
        ) : d.kind === 'time' ? (
          <NumInput label={tr('דק׳ או דק׳:שנ׳', 'min or m:ss')} kind="clock" value={d.seconds} onChange={(v) => setD({ kind: 'time', seconds: v ?? 0 })} width={90} />
        ) : null}
      </Row>
      <Choice<'none' | 'zone' | 'pace'>
        options={[
          { value: 'none', label: tr('בלי קצב', 'No pace') },
          { value: 'zone', label: tr('זון', 'Zone') },
          { value: 'pace', label: tr('קצב', 'Pace') },
        ]}
        value={t.kind === 'zone' || t.kind === 'pace' ? t.kind : 'none'}
        onChange={(k) =>
          onChange({
            ...value,
            effort,
            target: k === 'zone' ? { kind: 'zone', zone: value.kind === 'interval' ? 4 : 1 } : k === 'pace' ? { kind: 'pace', fast: 270, slow: 285 } : { kind: 'none' },
          })
        }
      />
      {t.kind === 'zone' ? (
        <Choice<Zone> options={ZONES.map((z) => ({ value: z, label: `Z${z}` }))} value={t.zone} onChange={(zone) => setT({ kind: 'zone', zone })} />
      ) : t.kind === 'pace' ? (
        <Row>
          <NumInput label={tr('מהיר', 'Fast')} kind="clock" value={t.fast} onChange={(v) => setT({ ...t, fast: v ?? 0 })} />
          <T>–</T>
          <NumInput label={tr('איטי', 'Slow')} kind="clock" value={t.slow} onChange={(v) => setT({ ...t, slow: v ?? 0 })} />
          <T kind="small">{tr('לק"מ', '/km')}</T>
        </Row>
      ) : null}
      <RpePicker value={effort} onChange={setEffort} />
      <Field
        value={value.note ?? ''}
        onChangeText={(note) => onChange({ ...value, note: note || undefined })}
        placeholder={tr('הערה לצעד (לא חובה)', 'Note for this step (optional)')}
      />
    </View>
  );
}

// ------------------------------------------------------------ run nodes

/** Edits a list of run nodes; used at the top of a repeat. */
function NodeList({ nodes, onChange }: { nodes: RunNode[]; onChange: (n: RunNode[]) => void }) {
  const tr = useTr();
  return (
    <View style={{ gap: space.md }}>
      {nodes.map((n, i) => (
        <View key={n.id} style={{ gap: space.xs }}>
          <Row style={{ justifyContent: 'flex-end' }}>
            <ItemControls
              onUp={i > 0 ? () => onChange(list.move(nodes, i, -1)) : undefined}
              onDown={i < nodes.length - 1 ? () => onChange(list.move(nodes, i, 1)) : undefined}
              onCopy={() => onChange(list.insert(nodes, i + 1, cloneNode(n)))}
              onDelete={() => onChange(list.remove(nodes, i))}
            />
          </Row>
          <RunNodeEditor value={n} onChange={(v) => onChange(list.set(nodes, i, v))} />
        </View>
      ))}
      <Row>
        <Button kind="ghost" title={tr('+ צעד', '+ Step')} onPress={() => onChange([...nodes, step('interval', { kind: 'distance', meters: 400 }, { kind: 'zone', zone: 4 })])} />
      </Row>
    </View>
  );
}

export function RunNodeEditor({ value, onChange }: { value: RunNode; onChange: (n: RunNode) => void }) {
  if (value.type === 'step') return <StepEditor value={value} onChange={onChange} />;
  if (value.type === 'repeat') return <RepeatEditor value={value} onChange={onChange} />;
  return <ProgressionEditor value={value} onChange={onChange} />;
}

function RepeatEditor({ value, onChange }: { value: RepeatBlock; onChange: (n: RepeatBlock) => void }) {
  const tr = useTr();
  return (
    <View style={{ gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.sm }}>
      <Row>
        <T style={{ fontWeight: '800' }}>{tr('חזרות', 'Repeat')}</T>
        <NumInput value={value.times} onChange={(v) => onChange({ ...value, times: Math.max(1, Math.min(50, v ?? 1)) })} width={60} />
        <T>×</T>
      </Row>
      <NodeList nodes={value.children} onChange={(children) => onChange({ ...value, children })} />
    </View>
  );
}

function ProgressionEditor({ value, onChange }: { value: ProgressionBlock; onChange: (n: ProgressionBlock) => void }) {
  const tr = useTr();
  const segs = value.segmentMeters > 0 ? Math.ceil(value.totalMeters / value.segmentMeters) : 0;
  return (
    <View style={{ gap: space.sm, borderWidth: 1, borderColor: colors.interval, borderRadius: radius.md, padding: space.sm }}>
      <T style={{ fontWeight: '800' }}>{tr('ריצה מתגברת', 'Progression run')}</T>
      <Row style={styles.wrap}>
        <NumInput label={tr('סה"כ מטרים', 'Total meters')} value={value.totalMeters} onChange={(v) => onChange({ ...value, totalMeters: v ?? 0 })} width={100} />
        <NumInput label={tr('מהיר יותר כל (מ׳)', 'Faster every (m)')} value={value.segmentMeters} onChange={(v) => onChange({ ...value, segmentMeters: v ?? 1000 })} width={110} />
      </Row>
      <T kind="small">{tr(`${segs} מקטעים`, `${segs} segments`)}</T>
      <Choice<'pace' | 'zone'>
        options={[
          { value: 'zone', label: tr('לפי זונים', 'By zones') },
          { value: 'pace', label: tr('לפי קצב', 'By pace') },
        ]}
        value={value.mode}
        onChange={(mode) =>
          onChange(mode === 'pace' ? { ...value, mode, startPace: value.startPace ?? 330, stepSec: value.stepSec ?? 10, toleranceSec: value.toleranceSec ?? 10 } : { ...value, mode, fromZone: value.fromZone ?? 2, toZone: value.toZone ?? 4 })
        }
      />
      {value.mode === 'pace' ? (
        <Row style={styles.wrap}>
          <NumInput label={tr('קצב התחלה', 'Start pace')} kind="clock" value={value.startPace} onChange={(v) => onChange({ ...value, startPace: v })} width={90} />
          <NumInput label={tr('מהר יותר ב-(שנ׳)', 'Faster by (s)')} value={value.stepSec} onChange={(v) => onChange({ ...value, stepSec: v })} width={100} />
          <NumInput label={tr('טווח ± (שנ׳)', 'Window ± (s)')} value={value.toleranceSec} onChange={(v) => onChange({ ...value, toleranceSec: v })} width={90} />
        </Row>
      ) : (
        <Row>
          <T kind="small">{tr('מ-', 'From')}</T>
          <Choice<Zone> options={ZONES.map((z) => ({ value: z, label: `Z${z}` }))} value={value.fromZone ?? 2} onChange={(fromZone) => onChange({ ...value, fromZone })} />
          <T kind="small">{tr('עד', 'to')}</T>
          <Choice<Zone> options={ZONES.map((z) => ({ value: z, label: `Z${z}` }))} value={value.toZone ?? 4} onChange={(toZone) => onChange({ ...value, toZone })} />
        </Row>
      )}
    </View>
  );
}

// -------------------------------------------------------------- ladder

/** Builds ladder steps from "400,600,800" with recoveries between rungs. */
export function ladderSteps(distances: number[], recoveryMeters: number, zone: Zone): RunNode[] {
  return distances.flatMap((d, i) => [
    step('interval', { kind: 'distance', meters: d }, { kind: 'zone', zone }),
    ...(i < distances.length - 1 && recoveryMeters > 0 ? [step('recovery', { kind: 'distance', meters: recoveryMeters }, { kind: 'zone', zone: 1 })] : []),
  ]);
}

export function LadderForm({ onAdd, onCancel }: { onAdd: (nodes: RunNode[]) => void; onCancel: () => void }) {
  const tr = useTr();
  const [rungs, setRungs] = useState('400,600,800,600,400');
  const [recovery, setRecovery] = useState<number | undefined>(200);
  const [zone, setZone] = useState<Zone>(5);
  const distances = rungs
    .split(/[,\s]+/)
    .map(Number)
    .filter((n) => n > 0);
  return (
    <View style={{ gap: space.sm, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.md, padding: space.sm }}>
      <T style={{ fontWeight: '800' }}>{tr('סולם', 'Ladder')}</T>
      <Field label={tr('מרחקים במטרים, מופרדים בפסיק', 'Distances in meters, comma separated')} value={rungs} onChangeText={setRungs} keyboardType="numbers-and-punctuation" />
      <Row>
        <NumInput label={tr('התאוששות (מ׳)', 'Recovery (m)')} value={recovery} onChange={setRecovery} width={100} />
      </Row>
      <Choice<Zone> options={ZONES.map((z) => ({ value: z, label: `Z${z}` }))} value={zone} onChange={setZone} />
      <Row>
        <Button title={tr('הוסף', 'Add')} disabled={!distances.length} onPress={() => onAdd(ladderSteps(distances, recovery ?? 0, zone))} />
        <Button kind="ghost" title={tr('ביטול', 'Cancel')} onPress={onCancel} />
      </Row>
    </View>
  );
}

// -------------------------------------------------------------- strength

function ExerciseEditor({
  value,
  onChange,
  exercises,
  timed,
}: {
  value: StrengthExercise;
  onChange: (e: StrengthExercise) => void;
  exercises: Map<string, Exercise>;
  timed: boolean;
}) {
  const tr = useTr();
  const locale = useLocale();
  const [picking, setPicking] = useState(false);
  const byTime = value.sets.some((s) => s.seconds != null);
  const setSet = (i: number, s: SetSpec) => onChange({ ...value, sets: list.set(value.sets, i, s) });

  return (
    <View style={{ gap: space.sm }}>
      <Pressable onPress={() => setPicking(true)}>
        <T style={{ fontWeight: '800', color: value.exerciseId ? colors.text : colors.accent }}>
          {value.exerciseId ? exerciseName(exercises.get(value.exerciseId), locale, value.exerciseId) : tr('בחר תרגיל ›', 'Pick exercise ›')}
        </T>
      </Pressable>
      <ExercisePicker
        visible={picking}
        exercises={exercises}
        onClose={() => setPicking(false)}
        onPick={(exerciseId) => {
          setPicking(false);
          onChange({ ...value, exerciseId });
        }}
      />
      <Choice<'reps' | 'time'>
        options={[
          { value: 'reps', label: tr('חזרות', 'Reps') },
          { value: 'time', label: tr('זמן', 'Time') },
        ]}
        value={byTime ? 'time' : 'reps'}
        onChange={(m) =>
          onChange({
            ...value,
            sets: value.sets.map((s) => (m === 'time' ? { seconds: 30, weightKg: s.weightKg } : { reps: 10, weightKg: s.weightKg })),
          })
        }
      />
      {value.sets.map((s, i) => (
        <Row key={i}>
          <T kind="small" style={{ width: 40 }}>
            {timed ? '' : `${tr('סט', 'Set')} ${i + 1}`}
          </T>
          {byTime ? (
            <NumInput value={s.seconds} onChange={(v) => setSet(i, { ...s, seconds: v })} placeholder={tr('שנ׳', 'sec')} />
          ) : (
            <>
              <NumInput value={s.reps} onChange={(v) => setSet(i, { ...s, reps: v })} placeholder={tr('חזרות', 'reps')} />
              <T>–</T>
              <NumInput value={s.repsMax} onChange={(v) => setSet(i, { ...s, repsMax: v })} placeholder={tr('עד', 'max')} width={56} />
            </>
          )}
          <T>×</T>
          <NumInput kind="dec" value={s.weightKg} onChange={(v) => setSet(i, { ...s, weightKg: v })} placeholder={tr('ק"ג', 'kg')} />
          {value.sets.length > 1 && !timed ? (
            <Pressable onPress={() => onChange({ ...value, sets: list.remove(value.sets, i) })} hitSlop={8}>
              <T style={{ color: colors.bad }}>✕</T>
            </Pressable>
          ) : null}
        </Row>
      ))}
      {!timed ? (
        <Row>
          <Button kind="ghost" title={tr('+ סט', '+ Set')} onPress={() => onChange({ ...value, sets: [...value.sets, { ...value.sets[value.sets.length - 1] }] })} />
        </Row>
      ) : null}
      <Row style={styles.wrap}>
        {!timed ? <NumInput label={tr('מנוחה (שנ׳)', 'Rest (s)')} value={value.restSec} onChange={(restSec) => onChange({ ...value, restSec })} width={80} /> : null}
        <NumInput label="RIR" value={value.rir} onChange={(rir) => onChange({ ...value, rir })} width={56} />
        <View style={{ width: 96 }}>
          <T kind="small">{tr('טמפו', 'Tempo')}</T>
          <Field value={value.tempo ?? ''} onChangeText={(tempo) => onChange({ ...value, tempo: tempo || undefined })} placeholder="3-1-1-0" />
        </View>
      </Row>
      <RpePicker single value={value.rpe ? { min: value.rpe, max: value.rpe } : undefined} onChange={(e) => onChange({ ...value, rpe: e?.min })} />
      <Field value={value.note ?? ''} onChangeText={(note) => onChange({ ...value, note: note || undefined })} placeholder={tr('הערה (לא חובה)', 'Note (optional)')} />
    </View>
  );
}

export function StrengthBlockEditor({
  value,
  onChange,
  exercises,
}: {
  value: StrengthBlock;
  onChange: (b: StrengthBlock) => void;
  exercises: Map<string, Exercise>;
}) {
  const tr = useTr();
  const locale = useLocale();
  const timed = value.format === 'amrap' || value.format === 'emom' || value.format === 'fortime';
  const rounds = value.format === 'superset' || value.format === 'circuit' || value.format === 'fortime';
  const newExercise = (): StrengthExercise => ({ exerciseId: '', sets: timed ? [{ reps: 10 }] : [{ reps: 10 }, { reps: 10 }, { reps: 10 }], restSec: timed ? undefined : 90 });

  return (
    <View style={{ gap: space.sm }}>
      <Choice<StrengthFormat>
        options={(['straight', 'superset', 'circuit', 'amrap', 'emom', 'fortime'] as StrengthFormat[]).map((f) => ({ value: f, label: formatName(f, locale) }))}
        value={value.format}
        onChange={(format) =>
          onChange({
            ...value,
            format,
            rounds: format === 'superset' || format === 'circuit' || format === 'fortime' ? value.rounds ?? 3 : undefined,
            durationSec: format === 'amrap' || format === 'emom' || format === 'fortime' ? value.durationSec ?? 600 : undefined,
          })
        }
      />
      <Row style={styles.wrap}>
        {rounds ? <NumInput label={tr('סבבים', 'Rounds')} value={value.rounds} onChange={(r) => onChange({ ...value, rounds: r })} /> : null}
        {timed ? (
          <NumInput
            label={value.format === 'fortime' ? tr('הגבלת זמן (דק׳)', 'Time cap (min)') : tr('זמן (דק׳)', 'Length (min)')}
            kind="clock"
            value={value.durationSec}
            onChange={(durationSec) => onChange({ ...value, durationSec })}
            width={100}
          />
        ) : null}
        {value.format === 'superset' || value.format === 'circuit' ? (
          <NumInput label={tr('מנוחה בין סבבים (שנ׳)', 'Rest between rounds (s)')} value={value.restAfterRoundSec} onChange={(r) => onChange({ ...value, restAfterRoundSec: r })} width={150} />
        ) : null}
      </Row>
      {value.format === 'emom' ? (
        <T kind="small">{tr('כל דקה תרגיל אחר, לפי הסדר.', 'Each minute the next exercise, in order.')}</T>
      ) : null}
      {value.exercises.map((e, i) => (
        <View key={i} style={{ gap: space.xs, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
          <Row style={{ justifyContent: 'flex-end' }}>
            <ItemControls
              onUp={i > 0 ? () => onChange({ ...value, exercises: list.move(value.exercises, i, -1) }) : undefined}
              onDown={i < value.exercises.length - 1 ? () => onChange({ ...value, exercises: list.move(value.exercises, i, 1) }) : undefined}
              onDelete={() => onChange({ ...value, exercises: list.remove(value.exercises, i) })}
            />
          </Row>
          <ExerciseEditor value={e} timed={timed} exercises={exercises} onChange={(v) => onChange({ ...value, exercises: list.set(value.exercises, i, v) })} />
        </View>
      ))}
      <Row>
        <Button kind="ghost" title={tr('+ תרגיל', '+ Exercise')} onPress={() => onChange({ ...value, exercises: [...value.exercises, newExercise()] })} />
      </Row>
      <Field value={value.note ?? ''} onChangeText={(note) => onChange({ ...value, note: note || undefined })} placeholder={tr('הערה לבלוק (לא חובה)', 'Block note (optional)')} />
    </View>
  );
}

export function ExercisePicker({
  visible,
  exercises,
  onPick,
  onClose,
}: {
  visible: boolean;
  exercises: Map<string, Exercise>;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const tr = useTr();
  const locale = useLocale();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const shown = filterExercises([...exercises.values()], category, query).sort((a, b) =>
    exerciseName(a, locale).localeCompare(exerciseName(b, locale)),
  );
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ padding: space.md, gap: space.sm }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T kind="h2">{tr('בחירת תרגיל', 'Pick an exercise')}</T>
            <Button kind="ghost" title={tr('סגור', 'Close')} onPress={onClose} />
          </Row>
          <Field value={query} onChangeText={setQuery} placeholder={tr('חיפוש', 'Search')} autoFocus />
          <Row style={styles.wrap}>
            <Chip label={tr('הכל', 'All')} selected={category === 'all'} onPress={() => setCategory('all')} />
            {EXERCISE_CATEGORIES.map((c) => (
              <Chip key={c} label={CATEGORY_NAMES[c][locale]} selected={category === c} onPress={() => setCategory(c)} />
            ))}
          </Row>
        </View>
        <ScrollView contentContainerStyle={{ padding: space.md, gap: 2 }} keyboardShouldPersistTaps="handled">
          {shown.map((e) => (
            <Pressable key={e.id} onPress={() => onPick(e.id)} style={({ pressed }) => ({ paddingVertical: 10, opacity: pressed ? 0.6 : 1, borderBottomWidth: 1, borderBottomColor: colors.border })}>
              <T>{exerciseName(e, locale)}</T>
              <T kind="small">{e.categories.map((c) => CATEGORY_NAMES[c]?.[locale] ?? c).join(' · ')}</T>
            </Pressable>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
