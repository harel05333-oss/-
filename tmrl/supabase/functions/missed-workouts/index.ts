// Runs every 10 minutes (pg_cron, see SETUP.md). When a published workout's day
// ends without a result, it becomes "missed" and the coach gets a push at once.
// Protected by the CRON_SECRET header, not by a user login.
import { admin, env, HttpError, json, sendPush, serve, t } from '../_shared/util.ts';

serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) throw new HttpError(401, 'bad secret');
  const db = admin();
  const { data: missed, error } = await db.rpc('mark_missed');
  if (error) throw error;
  if (!missed?.length) return json({ missed: 0 });

  const coachIds = [...new Set(missed.map((m: { coach_id: string }) => m.coach_id).filter(Boolean))];
  const { data: coaches } = await db.from('profiles').select('id, push_token, locale').in('id', coachIds);
  const byId = new Map((coaches ?? []).map((c) => [c.id, c]));

  await sendPush(
    missed.map((m: { coach_id: string; athlete_id: string; athlete_name: string; title: string; day: string; workout_id: string }) => {
      const c = byId.get(m.coach_id);
      return {
        to: c?.push_token,
        title: t(c?.locale, `${m.athlete_name} פספס אימון`, `${m.athlete_name} missed a workout`),
        body: `${m.title} · ${m.day}`,
        data: { type: 'missed', athlete_id: m.athlete_id, planned_id: m.workout_id },
      };
    }),
  );
  return json({ missed: missed.length });
});
