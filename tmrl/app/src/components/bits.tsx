import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import type { Comment, Status } from '../lib/db';
import { useTr } from '../lib/i18n';
import { useSession } from '../lib/session';
import { callFunction, supabase } from '../lib/supabase';
import { colors, radius, space } from '../lib/theme';
import { Button, Field, Row, T } from './ui';

export function StatusBadge({ status }: { status: Status }) {
  const tr = useTr();
  const map: Record<Status, { color: string; label: string }> = {
    planned: { color: colors.textMuted, label: tr('מתוכנן', 'Planned') },
    completed: { color: colors.good, label: tr('הושלם', 'Done') },
    partial: { color: colors.warn, label: tr('חלקי', 'Partial') },
    missed: { color: colors.bad, label: tr('פוספס', 'Missed') },
  };
  const m = map[status];
  return (
    <View style={{ borderRadius: 999, borderWidth: 1, borderColor: m.color, paddingHorizontal: 8, paddingVertical: 2 }}>
      <T kind="small" style={{ color: m.color, fontWeight: '700' }}>
        {m.label}
      </T>
    </View>
  );
}

export function sportLabel(sport: string, tr: ReturnType<typeof useTr>) {
  return sport === 'run' ? tr('ריצה', 'Run') : sport === 'strength' ? tr('כוח', 'Strength') : tr('משולב', 'Mixed');
}

/**
 * A comment thread: on one workout (plannedId) or the general chat (plannedId null).
 * New messages appear live; opening the thread marks the other side's messages read.
 */
export function Thread({ athleteId, plannedId, inline }: { athleteId: string; plannedId: string | null; inline?: boolean }) {
  const tr = useTr();
  const { session } = useSession();
  const me = session?.user.id;
  const [items, setItems] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    let q = supabase.from('comments').select('*').eq('athlete_id', athleteId).order('created_at');
    q = plannedId ? q.eq('planned_id', plannedId) : q.is('planned_id', null);
    const { data } = await q;
    const rows = (data ?? []) as Comment[];
    setItems(rows);
    const unread = rows.filter((c) => c.author_id !== me && !c.read_at).map((c) => c.id);
    if (unread.length) await supabase.from('comments').update({ read_at: new Date().toISOString() }).in('id', unread);
  }, [athleteId, plannedId, me]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`comments-${athleteId}-${plannedId ?? 'chat'}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comments', filter: `athlete_id=eq.${athleteId}` }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [athleteId, plannedId, load]);

  const send = async () => {
    if (!me || !text.trim()) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('comments')
      .insert({ athlete_id: athleteId, planned_id: plannedId, author_id: me, body: text.trim() })
      .select('id')
      .single();
    setBusy(false);
    if (error) return;
    setText('');
    load();
    callFunction('notify', { type: 'comment', comment_id: data.id }).catch(() => undefined);
  };

  const bubbles = items.map((c) => {
    const mine = c.author_id === me;
    return (
      <View
        key={c.id}
        style={{
          alignSelf: mine ? 'flex-end' : 'flex-start',
          maxWidth: '85%',
          backgroundColor: mine ? colors.accent : colors.cardRaised,
          borderRadius: radius.md,
          padding: space.sm,
          marginVertical: 2,
        }}
      >
        <T>{c.body}</T>
        <T kind="small" style={{ color: mine ? '#dbeafe' : colors.textFaint }}>
          {new Date(c.created_at).toLocaleString([], { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </T>
      </View>
    );
  });

  const composer = (
    <Row style={{ alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}>
        <Field value={text} onChangeText={setText} placeholder={tr('כתוב הודעה…', 'Write a message…')} multiline />
      </View>
      <Button title={tr('שלח', 'Send')} onPress={send} loading={busy} disabled={!text.trim()} />
    </Row>
  );

  if (inline) {
    return (
      <View style={{ gap: space.sm }}>
        {items.length ? bubbles : <T kind="small">{tr('אין עדיין תגובות.', 'No comments yet.')}</T>}
        {composer}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, padding: space.md, gap: space.sm }}>
      <FlatList data={bubbles} renderItem={({ item }) => item} keyExtractor={(_, i) => String(i)} />
      {composer}
    </View>
  );
}
