import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';
import { Button, Card, Empty, ErrorText, Loading, Row, Screen, T } from '../../components/ui';
import { addDays, formatDistance, isoDay, todayInIsrael, weekStart } from '../../core/format';
import { must, type DashboardRow } from '../../lib/db';
import { shortDate, useLocale, useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors, radius, space } from '../../lib/theme';

function pct(a: number, b: number) {
  return b ? Math.round((a / b) * 100) : null;
}

function pctColor(p: number | null) {
  if (p == null) return colors.textMuted;
  return p >= 85 ? colors.good : p >= 60 ? colors.warn : colors.bad;
}

/** Every athlete at a glance: this week's compliance, volume, flags. */
export default function Dashboard() {
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [start, setStart] = useState(() => isoDay(weekStart(new Date(`${todayInIsrael()}T12:00:00Z`))));
  const [rows, setRows] = useState<DashboardRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [inviting, setInviting] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows((await must(supabase.rpc('coach_dashboard', { week: start }))) as DashboardRow[]);
    } catch (e) {
      setError(e);
      setRows([]);
    }
  }, [start]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const invite = async () => {
    if (!profile) return;
    setInviting(true);
    try {
      const row = (await must(supabase.from('coach_invites').insert({ coach_id: profile.id }).select('code').single())) as { code: string };
      setCode(row.code);
      await Share.share({
        message: tr(
          `הצטרף אליי ל-TMRL. הורד את האפליקציה, התחבר עם המייל שלך והקלד את הקוד: ${row.code}`,
          `Join me on TMRL. Install the app, sign in with your email and enter the code: ${row.code}`,
        ),
      });
    } catch (e) {
      setError(e);
    } finally {
      setInviting(false);
    }
  };

  const list = rows ?? [];
  const totals = list.reduce(
    (s, r) => ({ planned: s.planned + r.planned_count, done: s.done + r.done_count }),
    { planned: 0, done: 0 },
  );
  const teamPct = pct(totals.done, totals.planned);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button kind="ghost" title={tr('‹ קודם', '‹ Prev')} onPress={() => setStart(addDays(start, -7))} />
        <T kind="h2">
          {shortDate(start)} – {shortDate(addDays(start, 6))}
        </T>
        <Button kind="ghost" title={tr('הבא ›', 'Next ›')} onPress={() => setStart(addDays(start, 7))} />
      </Row>
      <ErrorText error={error} />
      {rows === null ? (
        <Loading />
      ) : (
        <>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <T kind="h2">{tr('ביצוע קבוצתי השבוע', 'Team compliance this week')}</T>
              <T kind="h2" style={{ color: pctColor(teamPct) }}>{teamPct == null ? '–' : `${teamPct}%`}</T>
            </Row>
            <T kind="muted">
              {tr(`${totals.done} מתוך ${totals.planned} אימונים`, `${totals.done} of ${totals.planned} workouts`)}
            </T>
          </Card>

          {list.length === 0 ? <Empty text={tr('עוד אין מתאמנים. שלח קוד הצטרפות כדי להתחיל.', 'No athletes yet. Send an invite code to start.')} /> : null}

          {list.map((r) => {
            const week = pct(r.done_count, r.planned_count);
            const month = pct(r.done_4w, r.planned_4w);
            const flags: { text: string; color: string }[] = [];
            if (r.missed_count) flags.push({ text: tr(`${r.missed_count} פוספסו`, `${r.missed_count} missed`), color: colors.bad });
            if (r.pain_flag) flags.push({ text: tr('דיווח כאב', 'Pain reported'), color: colors.bad });
            if (r.unread) flags.push({ text: tr(`${r.unread} הודעות`, `${r.unread} messages`), color: colors.accent });
            if (!r.next_week_published) flags.push({ text: tr('שבוע הבא לא פורסם', 'Next week not published'), color: colors.warn });
            return (
              <Card key={r.athlete_id} onPress={() => router.push(`/athlete/${r.athlete_id}?week=${start}`)}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T kind="h2" style={{ flex: 1 }}>{r.full_name}</T>
                  <T kind="h2" style={{ color: pctColor(week) }}>{week == null ? '–' : `${week}%`}</T>
                </Row>
                <T kind="muted">
                  {tr(`${r.done_count}/${r.planned_count} אימונים`, `${r.done_count}/${r.planned_count} workouts`)}
                  {' · '}
                  {formatDistance(r.done_meters, locale)} / {formatDistance(r.planned_meters, locale)}
                  {r.strength_done ? tr(` · ${r.strength_done} כוח`, ` · ${r.strength_done} strength`) : ''}
                </T>
                <T kind="small">
                  {tr('4 שבועות:', '4 weeks:')} <T kind="small" style={{ color: pctColor(month) }}>{month == null ? '–' : `${month}%`}</T>
                  {r.last_title
                    ? tr(
                        ` · אחרון: ${r.last_title} (${shortDate(r.last_at!.slice(0, 10))}${r.last_rpe ? `, RPE ${r.last_rpe}` : ''})`,
                        ` · Last: ${r.last_title} (${shortDate(r.last_at!.slice(0, 10))}${r.last_rpe ? `, RPE ${r.last_rpe}` : ''})`,
                      )
                    : ''}
                </T>
                {flags.length ? (
                  <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                    {flags.map((f) => (
                      <View key={f.text} style={{ borderRadius: radius.sm, borderWidth: 1, borderColor: f.color, paddingHorizontal: 6, paddingVertical: 1 }}>
                        <T kind="small" style={{ color: f.color }}>{f.text}</T>
                      </View>
                    ))}
                  </Row>
                ) : null}
              </Card>
            );
          })}
          {code ? (
            <Card>
              <T kind="small">{tr('קוד הצטרפות חד-פעמי (למתאמן אחד):', 'One-time join code (one athlete):')}</T>
              <T kind="title" selectable style={{ textAlign: 'center', letterSpacing: 4 }}>{code}</T>
            </Card>
          ) : null}
          <Button title={tr('+ הזמן מתאמן', '+ Invite athlete')} kind="secondary" onPress={invite} loading={inviting} />
        </>
      )}
    </Screen>
  );
}
