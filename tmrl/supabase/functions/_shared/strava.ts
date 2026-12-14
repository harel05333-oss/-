// Strava API helpers. Tokens live only in public.strava_links (service role).
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { env, HttpError } from './util.ts';

const API = 'https://www.strava.com/api/v3';

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number };
  scope?: string;
}

/** Exchanges the code from Strava's consent screen for tokens. */
export async function exchangeCode(code: string): Promise<TokenResponse> {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env('STRAVA_CLIENT_ID'),
      client_secret: env('STRAVA_CLIENT_SECRET'),
      code,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new HttpError(400, `Strava refused the code (${res.status})`);
  return await res.json();
}

/** A valid access token for the athlete, refreshing it when it is about to expire. */
export async function accessToken(db: SupabaseClient, athleteId: string): Promise<string | null> {
  const { data: link } = await db.from('strava_links').select('*').eq('athlete_id', athleteId).maybeSingle();
  if (!link) return null;
  if (new Date(link.expires_at).getTime() - Date.now() > 5 * 60_000) return link.access_token;
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env('STRAVA_CLIENT_ID'),
      client_secret: env('STRAVA_CLIENT_SECRET'),
      grant_type: 'refresh_token',
      refresh_token: link.refresh_token,
    }),
  });
  if (!res.ok) throw new Error(`Strava token refresh failed (${res.status})`);
  const tok: TokenResponse = await res.json();
  await db
    .from('strava_links')
    .update({
      access_token: tok.access_token,
      refresh_token: tok.refresh_token,
      expires_at: new Date(tok.expires_at * 1000).toISOString(),
    })
    .eq('athlete_id', athleteId);
  return tok.access_token;
}

/** Uploads a GPX file and waits (up to ~30 s) for Strava to turn it into an activity. */
export async function uploadGpx(
  token: string,
  gpx: Blob,
  opts: { name: string; description: string; externalId: string },
): Promise<number> {
  const form = new FormData();
  form.append('file', gpx, `${opts.externalId}.gpx`);
  form.append('data_type', 'gpx');
  form.append('name', opts.name);
  form.append('description', opts.description);
  form.append('external_id', opts.externalId);
  form.append('sport_type', 'Run');
  const res = await fetch(`${API}/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Strava upload failed (${res.status}): ${await res.text()}`);
  let upload = await res.json();
  for (let i = 0; i < 15 && !upload.activity_id && !upload.error; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await fetch(`${API}/uploads/${upload.id}`, { headers: { Authorization: `Bearer ${token}` } });
    upload = await poll.json();
  }
  if (upload.error) throw new Error(`Strava could not read the file: ${upload.error}`);
  if (!upload.activity_id) throw new Error('Strava is still processing the upload');
  return upload.activity_id;
}

/** Creates an activity without GPS: strength work, or a treadmill run. */
export async function createActivity(
  token: string,
  a: {
    name: string;
    sportType: 'Run' | 'WeightTraining' | 'Workout';
    startIso: string;
    elapsedSec: number;
    description: string;
    distanceM?: number;
    trainer?: boolean;
  },
): Promise<number> {
  const body = new URLSearchParams({
    name: a.name,
    sport_type: a.sportType,
    start_date_local: a.startIso,
    elapsed_time: String(Math.max(1, Math.round(a.elapsedSec))),
    description: a.description,
  });
  if (a.distanceM) body.set('distance', String(a.distanceM));
  if (a.trainer) body.set('trainer', '1');
  const res = await fetch(`${API}/activities`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) throw new Error(`Strava activity failed (${res.status}): ${await res.text()}`);
  return (await res.json()).id;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** GPX 1.1 from the saved track: [[seconds since start, lat, lon, alt, distance], ...]. Same as the app's core/export.ts. */
export function buildGpx(title: string, startedAtMs: number, track: [number, number, number, number | null, number][]): string {
  const pts = track
    .map(([sec, lat, lon, alt]) => {
      const time = new Date(startedAtMs + sec * 1000).toISOString();
      const ele = alt != null ? `<ele>${alt.toFixed(1)}</ele>` : '';
      return `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}">${ele}<time>${time}</time></trkpt>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TMRL" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${esc(title)}</name><time>${new Date(startedAtMs).toISOString()}</time></metadata>
<trk><name>${esc(title)}</name><type>running</type><trkseg>
${pts}
</trkseg></trk>
</gpx>
`;
}
