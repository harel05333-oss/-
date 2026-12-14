// Push for things that happen in the app between coach and athlete.
// Body: { type: 'comment', comment_id } | { type: 'moved', planned_id } | { type: 'week', athlete_id, week_start }
// The caller must be allowed to see the row (checked with the caller's own login).
import { admin, caller, HttpError, json, sendPush, serve, t } from '../_shared/util.ts';

serve(async (req) => {
  const { id: userId, client } = await caller(req);
  const body = await req.json().catch(() => ({}));
  const db = admin();

  const profile = async (id: string) =>
    (await db.from('profiles').select('id, full_name, push_token, locale, coach_id').eq('id', id).single()).data;

  if (body.type === 'comment') {
    // Read through the caller's client: Row Level Security proves they may see it.
    const { data: c } = await client.from('comments').select('*').eq('id', body.comment_id).maybeSingle();
    if (!c || c.author_id !== userId) throw new HttpError(404, 'not found');
    const athlete = await profile(c.athlete_id);
    const toId = userId === c.athlete_id ? athlete?.coach_id : c.athlete_id;
    if (!toId) return json({ sent: 0 });
    const to = await profile(toId);
    const from = await profile(userId);
    await sendPush([
      {
        to: to?.push_token,
        title: t(to?.locale, `הודעה מ${from?.full_name ?? ''}`, `Message from ${from?.full_name ?? ''}`),
        body: c.body.slice(0, 140),
        data: { type: 'comment', athlete_id: c.athlete_id, planned_id: c.planned_id },
      },
    ]);
    return json({ sent: 1 });
  }

  if (body.type === 'moved') {
    const { data: w } = await client.from('planned_workouts').select('*').eq('id', body.planned_id).maybeSingle();
    if (!w || w.athlete_id !== userId) throw new HttpError(404, 'not found');
    const athlete = await profile(userId);
    if (!athlete?.coach_id) return json({ sent: 0 });
    const coach = await profile(athlete.coach_id);
    await sendPush([
      {
        to: coach?.push_token,
        title: t(coach?.locale, `${athlete.full_name} הזיז אימון`, `${athlete.full_name} moved a workout`),
        body: `${w.title}: ${w.moved_from} → ${w.day}`,
        data: { type: 'moved', athlete_id: userId, planned_id: w.id },
      },
    ]);
    return json({ sent: 1 });
  }

  if (body.type === 'week') {
    const { data: week } = await client
      .from('weeks')
      .select('*')
      .eq('athlete_id', body.athlete_id)
      .eq('week_start', body.week_start)
      .maybeSingle();
    const athlete = await profile(body.athlete_id);
    if (!week?.published_at || athlete?.coach_id !== userId) throw new HttpError(404, 'not found');
    await sendPush([
      {
        to: athlete.push_token,
        title: t(athlete.locale, 'השבוע החדש מחכה לך', 'Your new week is ready'),
        body: t(athlete.locale, 'המאמן פרסם את האימונים לשבוע', 'Your coach published the week'),
        data: { type: 'week', week_start: body.week_start },
      },
    ]);
    return json({ sent: 1 });
  }

  throw new HttpError(400, 'unknown type');
});
