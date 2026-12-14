// Links the signed-in athlete's Strava account.
// Body: { code } from Strava's consent screen, or { disconnect: true }.
import { exchangeCode } from '../_shared/strava.ts';
import { admin, caller, HttpError, json, serve } from '../_shared/util.ts';

serve(async (req) => {
  const { id } = await caller(req);
  const body = await req.json().catch(() => ({}));
  const db = admin();

  if (body.disconnect) {
    await db.from('strava_links').delete().eq('athlete_id', id);
    return json({ connected: false });
  }

  if (typeof body.code !== 'string' || body.code.length > 200) throw new HttpError(400, 'missing code');
  const tok = await exchangeCode(body.code);
  if (!tok.scope?.includes('activity:write') && !(body.scope ?? '').includes('activity:write')) {
    throw new HttpError(400, 'TMRL needs permission to upload activities');
  }
  const { error } = await db.from('strava_links').upsert({
    athlete_id: id,
    strava_athlete_id: tok.athlete?.id ?? 0,
    access_token: tok.access_token,
    refresh_token: tok.refresh_token,
    expires_at: new Date(tok.expires_at * 1000).toISOString(),
    scope: tok.scope ?? body.scope ?? null,
  });
  if (error) throw error;
  return json({ connected: true });
});
