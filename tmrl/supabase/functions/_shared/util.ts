// Shared helpers for TMRL Edge Functions (Deno).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret ${name}`);
  return v;
}

/** Service-role client: bypasses Row Level Security. Use only after checking the caller. */
export function admin(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
}

/** The signed-in caller, from the request's JWT. Throws when there is none. */
export async function caller(req: Request): Promise<{ id: string; client: SupabaseClient }> {
  const auth = req.headers.get('Authorization') ?? '';
  const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (error || !data.user) throw new HttpError(401, 'not signed in');
  return { id: data.user.id, client };
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Wraps a handler with CORS, JSON errors and a POST-only rule. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
    try {
      return await handler(req);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      console.error(e);
      return json({ error: e instanceof Error ? e.message : String(e) }, status);
    }
  });
}

// ------------------------------------------------------------------- push

export interface Push {
  to: string | null | undefined;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Sends Expo push notifications. Messages without a token are skipped. */
export async function sendPush(messages: Push[]): Promise<void> {
  const valid = messages.filter((m) => m.to && /^Expo(nent)?PushToken\[.+\]$/.test(m.to));
  if (!valid.length) return;
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(valid.map((m) => ({ to: m.to, title: m.title, body: m.body, data: m.data ?? {}, sound: 'default' }))),
  });
  if (!res.ok) console.error('push failed', res.status, await res.text());
}

/** Picks the Hebrew or English text for a profile's language. */
export function t(locale: string | null | undefined, he: string, en: string): string {
  return locale === 'en' ? en : he;
}
