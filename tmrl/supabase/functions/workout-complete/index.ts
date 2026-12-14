// Called by the athlete's app right after a workout is saved.
// 1. Tells the coach (push).  2. Sends the workout to Strava.
// Body: { completed_id }. Safe to call again: a finished upload is not repeated.
import { accessToken, buildGpx, createActivity, uploadGpx } from '../_shared/strava.ts';
import { admin, caller, HttpError, json, sendPush, serve, t } from '../_shared/util.ts';

serve(async (req) => {
  const { id: userId } = await caller(req);
  const { completed_id: completedId, notify = true } = await req.json().catch(() => ({}));
  if (typeof completedId !== 'string') throw new HttpError(400, 'missing completed_id');

  const db = admin();
  const { data: w, error } = await db.from('completed_workouts').select('*').eq('id', completedId).maybeSingle();
  if (error) throw error;
  if (!w || w.athlete_id !== userId) throw new HttpError(404, 'not found');

  const { data: athlete } = await db.from('profiles').select('full_name, coach_id').eq('id', userId).single();

  // ---- coach notification (first call only)
  if (notify && athlete?.coach_id && w.strava_status === 'pending') {
    const { data: coach } = await db
      .from('profiles')
      .select('push_token, locale, notify_on_complete')
      .eq('id', athlete.coach_id)
      .single();
    if (coach?.notify_on_complete) {
      const km = w.distance_m ? ` · ${(w.distance_m / 1000).toFixed(1)} km` : '';
      await sendPush([
        {
          to: coach.push_token,
          title: t(coach.locale, `${athlete.full_name} סיים אימון`, `${athlete.full_name} finished a workout`),
          body: `${w.title}${km}${w.pain ? t(coach.locale, ' · סימן כאב', ' · reported pain') : ''}`,
          data: { type: 'completed', completed_id: w.id, athlete_id: userId },
        },
      ]);
    }
  }

  // ---- Strava
  if (w.strava_status === 'done' || w.strava_status === 'uploading') return json({ strava: w.strava_status });
  const token = await accessToken(db, userId);
  if (!token) {
    await db.from('completed_workouts').update({ strava_status: 'skipped' }).eq('id', w.id);
    return json({ strava: 'skipped' });
  }
  await db.from('completed_workouts').update({ strava_status: 'uploading', strava_error: null }).eq('id', w.id);

  try {
    const description = w.strava_description ?? 'Built in TMRL';
    const elapsed = (new Date(w.ended_at).getTime() - new Date(w.started_at).getTime()) / 1000;
    let activityId: number;
    const { data: track } = w.sport === 'run' && !w.treadmill
      ? await db.from('workout_tracks').select('points').eq('completed_id', w.id).maybeSingle()
      : { data: null };
    if (track?.points?.length > 1) {
      const gpx = buildGpx(w.title, new Date(w.started_at).getTime(), track.points);
      const file = new Blob([gpx], { type: 'application/gpx+xml' });
      activityId = await uploadGpx(token, file, { name: w.title, description, externalId: `tmrl-${w.id}` });
    } else {
      activityId = await createActivity(token, {
        name: w.title,
        sportType: w.sport === 'run' ? 'Run' : w.sport === 'strength' ? 'WeightTraining' : 'Workout',
        // Strava wants the athlete's local clock time here, without a zone.
        startIso: new Date(w.started_at).toLocaleString('sv-SE', { timeZone: 'Asia/Jerusalem' }).replace(' ', 'T'),
        elapsedSec: w.moving_s ?? elapsed,
        description,
        distanceM: w.distance_m ?? undefined,
        trainer: w.treadmill,
      });
    }
    await db
      .from('completed_workouts')
      .update({ strava_status: 'done', strava_activity_id: activityId })
      .eq('id', w.id);
    return json({ strava: 'done', activity_id: activityId });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.from('completed_workouts').update({ strava_status: 'error', strava_error: message.slice(0, 500) }).eq('id', w.id);
    return json({ strava: 'error', error: message }, 502);
  }
});
