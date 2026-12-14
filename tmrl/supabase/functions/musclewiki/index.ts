// MuscleWiki exercise videos. The API key never leaves the server.
//
// POST { action: 'match', force?: boolean }   (coach, with the usual Authorization header)
//   Finds the MuscleWiki exercise for each of our exercises by its English name,
//   and stores the id and name so the coach can check them in the app.
//
// GET ?exercise=<our id>&angle=front|side&gender=male|female&token=<user JWT>
//   Streams the demo video. Video players can't always send headers, so the
//   signed-in user's token may come in the query. Range requests pass through,
//   so seeking and looping work.
//
// Deploy with --no-verify-jwt: the function checks the token itself.
import { admin, cors, env, HttpError, json } from '../_shared/util.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { API, items, pickVideo, videoLinks } from '../_shared/musclewiki.ts';

async function mw(path: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, { headers: { 'X-API-Key': env('MUSCLEWIKI_API_KEY'), Accept: 'application/json' } });
  if (!res.ok) throw new HttpError(502, `MuscleWiki ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function userFrom(token: string) {
  if (!token) throw new HttpError(401, 'not signed in');
  const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'not signed in');
  return { id: data.user.id, client };
}

async function match(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { id, client } = await userFrom(token);
  const db = admin();
  const { data: me } = await db.from('profiles').select('role').eq('id', id).single();
  if (me?.role !== 'coach') throw new HttpError(403, 'coach only');
  const body = await req.json().catch(() => ({}));

  // Through the caller's client: only exercises this coach can see.
  let q = client.from('exercises').select('id, name_en, musclewiki_id');
  if (!body.force) q = q.is('musclewiki_id', null);
  const { data: rows, error } = await q;
  if (error) throw error;

  const results: { id: string; name: string; musclewiki_id: number | null; musclewiki_name: string | null }[] = [];
  for (const r of rows ?? []) {
    const found = items(await mw(`/search?q=${encodeURIComponent(r.name_en)}&limit=1`))[0];
    const mwId = found && Number(found.id);
    const mwName = found ? String(found.name ?? found.title ?? '') : null;
    if (mwId) {
      await db.from('exercises').update({ musclewiki_id: mwId, musclewiki_name: mwName, musclewiki_videos: null }).eq('id', r.id);
    }
    results.push({ id: r.id, name: r.name_en, musclewiki_id: mwId || null, musclewiki_name: mwName });
  }
  return json({ matched: results.filter((r) => r.musclewiki_id).length, total: results.length, results });
}

async function stream(req: Request, url: URL) {
  const { client } = await userFrom(url.searchParams.get('token') ?? (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
  // Row Level Security decides whether this user may see the exercise.
  const { data: ex } = await client.from('exercises').select('id, musclewiki_id, musclewiki_videos').eq('id', url.searchParams.get('exercise') ?? '').maybeSingle();
  if (!ex?.musclewiki_id) throw new HttpError(404, 'no video');

  let links = (ex.musclewiki_videos as string[] | null) ?? [];
  if (!links.length) {
    links = videoLinks(await mw(`/exercises/${ex.musclewiki_id}`));
    if (!links.length) links = videoLinks(await mw(`/exercises/${ex.musclewiki_id}/videos`));
    if (!links.length) throw new HttpError(404, 'no video');
    await admin().from('exercises').update({ musclewiki_videos: links }).eq('id', ex.id);
  }
  const link = pickVideo(links, url.searchParams.get('angle') ?? 'front', url.searchParams.get('gender') ?? 'male')!;
  if (!link.startsWith(API)) throw new HttpError(400, 'unexpected video host');

  const headers: Record<string, string> = { 'X-API-Key': env('MUSCLEWIKI_API_KEY') };
  const range = req.headers.get('Range');
  if (range) headers.Range = range;
  const up = await fetch(link, { headers });
  const out = new Headers(cors);
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = up.headers.get(h);
    if (v) out.set(h, v);
  }
  out.set('Cache-Control', 'private, max-age=86400');
  return new Response(up.body, { status: up.status, headers: out });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': `${cors['Access-Control-Allow-Headers']}, range` } });
  try {
    if (req.method === 'POST') return await match(req);
    if (req.method === 'GET') return await stream(req, new URL(req.url));
    return json({ error: 'GET or POST only' }, 405);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, status);
  }
});
