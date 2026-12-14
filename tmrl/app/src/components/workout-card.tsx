import { router } from 'expo-router';
import { formatClock, formatDistance } from '../core/format';
import type { PlannedWorkout } from '../lib/db';
import { useLocale, useTr } from '../lib/i18n';
import { sportLabel, StatusBadge } from './bits';
import { Card, Row, T } from './ui';

export function WorkoutCard({ w, big, onPress }: { w: PlannedWorkout; big?: boolean; onPress?: () => void }) {
  const tr = useTr();
  const locale = useLocale();
  const facts = [
    sportLabel(w.sport, tr),
    w.est_meters ? formatDistance(w.est_meters, locale) : '',
    w.est_seconds ? `~${formatClock(w.est_seconds)}` : '',
  ].filter(Boolean);
  return (
    <Card onPress={() => onPress ? onPress() : router.push(`/workout/${w.id}`)}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T kind={big ? 'title' : 'h2'} style={{ flex: 1 }}>
          {w.title}
        </T>
        <StatusBadge status={w.status} />
      </Row>
      <T kind="muted">{facts.join(' · ')}</T>
      {w.coach_note ? <T kind="small">“{w.coach_note}”</T> : null}
    </Card>
  );
}

