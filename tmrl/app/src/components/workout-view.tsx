import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { describeDuration, describeTarget, progressionSteps, STEP_NAMES } from '../core/expand';
import { describeEffort } from '../core/rpe';
import { describeSet } from '../core/strength';
import type { AthleteZones, Block, Exercise, Locale, RunNode, StepKind, StrengthBlock } from '../core/types';
import { exerciseName } from '../lib/db';
import { useLocale, useTr } from '../lib/i18n';
import { colors, radius, space } from '../lib/theme';
import { Row, T } from './ui';

export const stepColor = (k: StepKind) => colors[k];

export function formatName(f: StrengthBlock['format'], locale: Locale): string {
  const he: Record<StrengthBlock['format'], string> = {
    straight: 'סטים רגילים',
    superset: 'סופר-סט',
    circuit: 'סירקיט',
    amrap: 'AMRAP',
    emom: 'EMOM',
    fortime: 'For Time',
  };
  const en: Record<StrengthBlock['format'], string> = {
    straight: 'Straight sets',
    superset: 'Superset',
    circuit: 'Circuit',
    amrap: 'AMRAP',
    emom: 'EMOM',
    fortime: 'For Time',
  };
  return (locale === 'he' ? he : en)[f];
}

function StepRow({ kind, text, note }: { kind: StepKind; text: string; note?: string }) {
  const locale = useLocale();
  return (
    <Row style={{ alignItems: 'stretch' }}>
      <View style={{ width: 4, borderRadius: 2, backgroundColor: stepColor(kind) }} />
      <View style={{ flex: 1, paddingVertical: 2 }}>
        <T>
          <T style={{ fontWeight: '700', color: stepColor(kind) }}>{STEP_NAMES[locale][kind]}</T> · {text}
        </T>
        {note ? <T kind="small">{note}</T> : null}
      </View>
    </Row>
  );
}

function RunNodeView({ node, zones, depth = 0 }: { node: RunNode; zones: AthleteZones | null; depth?: number }) {
  const locale = useLocale();
  const tr = useTr();
  if (node.type === 'step') {
    const target = describeTarget(node.target, locale, zones);
    const effort = node.effort ? describeEffort(node.effort, locale) : '';
    return <StepRow kind={node.kind} text={[describeDuration(node.duration, locale), target, effort].filter(Boolean).join(' · ')} note={node.note} />;
  }
  if (node.type === 'repeat') {
    return (
      <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: space.sm, gap: space.xs }}>
        <T kind="h2">{tr(`חזור ${node.times} פעמים`, `Repeat ${node.times}×`)}</T>
        {node.children.map((c) => (
          <RunNodeView key={c.id} node={c} zones={zones} depth={depth + 1} />
        ))}
      </View>
    );
  }
  const segs = progressionSteps(node);
  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: space.sm, gap: space.xs }}>
      <T kind="h2">{tr('ריצה מתגברת', 'Progression run')}</T>
      {segs.map((s, i) => (
        <StepRow
          key={s.id}
          kind="interval"
          text={`${i + 1}. ${describeDuration(s.duration, locale)} · ${describeTarget(s.target, locale, zones)}`}
        />
      ))}
    </View>
  );
}

function StrengthView({ block, exercises }: { block: StrengthBlock; exercises: Map<string, Exercise> }) {
  const locale = useLocale();
  const tr = useTr();
  const header = [formatName(block.format, locale)];
  if (block.rounds && block.format !== 'straight') header.push(tr(`${block.rounds} סבבים`, `${block.rounds} rounds`));
  if (block.durationSec) header.push(`${Math.round(block.durationSec / 60)} ${tr("דק'", 'min')}`);
  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: space.sm, gap: space.sm }}>
      <T kind="h2">{header.join(' · ')}</T>
      {block.note ? <T kind="muted">{block.note}</T> : null}
      {block.exercises.map((ex, i) => {
        const info = exercises.get(ex.exerciseId);
        const sets = ex.sets.map((s) => describeSet(s, locale));
        const same = sets.every((s) => s === sets[0]);
        const setsText =
          block.format === 'straight'
            ? same
              ? `${ex.sets.length} × ${sets[0]}`
              : sets.join(' / ')
            : sets[0] ?? '';
        const extra = [
          ex.restSec && block.format === 'straight' ? tr(`מנוחה ${ex.restSec} שנ'`, `rest ${ex.restSec}s`) : '',
          ex.rir != null ? `RIR ${ex.rir}` : '',
          ex.rpe != null ? `RPE ${ex.rpe}` : '',
          ex.tempo ? tr(`טמפו ${ex.tempo}`, `tempo ${ex.tempo}`) : '',
        ].filter(Boolean);
        return (
          <Pressable key={`${ex.exerciseId}-${i}`} onPress={() => router.push(`/exercise/${ex.exerciseId}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '700' }}>{exerciseName(info, locale, ex.exerciseId)}</T>
                <T kind="muted">{[setsText, ...extra].join(' · ')}</T>
                {ex.note ? <T kind="small">{ex.note}</T> : null}
              </View>
              <T style={{ color: colors.accent }}>{tr('סרטון ›', 'Video ›')}</T>
            </Row>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Shows a whole workout: run steps in colour, strength blocks with their exercises. */
export function WorkoutView({
  blocks,
  zones,
  exercises,
}: {
  blocks: Block[];
  zones: AthleteZones | null;
  exercises: Map<string, Exercise>;
}) {
  return (
    <View style={{ gap: space.sm }}>
      {blocks.map((b) =>
        b.type === 'strength' ? (
          <StrengthView key={b.id} block={b} exercises={exercises} />
        ) : (
          <RunNodeView key={b.id} node={b} zones={zones} />
        ),
      )}
    </View>
  );
}
