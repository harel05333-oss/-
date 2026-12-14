// A stand-in for the Supabase client, for the demo build (EXPO_PUBLIC_DEMO=1).
// Same calls the screens make, answered from sample data kept in the browser.
// Nothing leaves the device.
import { buildSeed, DEMO_COACH, type Db, type Row } from './seed';

const KEY = 'tmrl.demo.db.v1';
const SESSION_KEY = 'tmrl.demo.user';

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

let db: Db = load();

/** The sample weeks are built around today, so they are rebuilt once a week. */
function thisSunday() {
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  return d.toDateString();
}

function load(): Db {
  try {
    const raw = store()?.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Db & { builtFor?: string };
      if (saved.builtFor === thisSunday()) return saved;
    }
  } catch {
    /* fall through to fresh data */
  }
  const fresh = { ...buildSeed(), builtFor: thisSunday() } as unknown as Db;
  try {
    store()?.setItem(KEY, JSON.stringify(fresh));
  } catch {
    /* ignore */
  }
  return fresh;
}

function save() {
  try {
    store()?.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked: the demo still works until reload */
  }
}

/** Puts the sample data back the way it started. */
export function resetDemo() {
  try {
    store()?.removeItem(KEY);
  } catch {
    /* ignore */
  }
  db = load();
}

let userId: string | null = (() => {
  try {
    return store()?.getItem(SESSION_KEY) ?? null;
  } catch {
    return null;
  }
})();

type Listener = (event: string, session: unknown) => void;
const listeners = new Set<Listener>();

function session() {
  return userId ? { access_token: 'demo', token_type: 'bearer', user: { id: userId, email: 'demo@tmrl.app' } } : null;
}

function setUser(id: string | null) {
  userId = id;
  try {
    if (id) store()?.setItem(SESSION_KEY, id);
    else store()?.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  const s = session();
  listeners.forEach((l) => l(id ? 'SIGNED_IN' : 'SIGNED_OUT', s));
}

/** Signs in as one of the sample people. */
export function demoSignIn(id: string) {
  setUser(id);
}

export function demoPeople() {
  return (db.profiles as Row[]).map((p) => ({ id: p.id as string, name: p.full_name as string, role: p.role as string }));
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const now = () => new Date().toISOString();

const DEFAULTS: Record<string, () => Row> = {
  profiles: () => ({ role: 'athlete', full_name: '', locale: 'he', coach_id: null, push_token: null, notify_on_complete: true, can_move_workouts: true }),
  coach_invites: () => ({ code: Math.random().toString(16).slice(2, 10).toUpperCase(), coach_id: userId, created_at: now(), used_by: null, used_at: null }),
  exercises: () => ({ id: uuid(), categories: [], muscles: [], equipment: null, video_url: null, video_url_female: null, image_url: null, tips_he: [], tips_en: [], created_at: now() }),
  workout_templates: () => ({ id: uuid(), description: null, blocks: [], target_rpe: null, est_meters: null, est_seconds: null, created_at: now(), updated_at: now() }),
  weeks: () => ({ note: null, published_at: null }),
  athlete_zones: () => ({ threshold: null, updated_at: now() }),
  planned_workouts: () => ({ id: uuid(), position: 0, template_id: null, description: null, coach_note: null, blocks: [], target_rpe: null, est_meters: null, est_seconds: null, status: 'planned', moved_from: null, created_at: now(), updated_at: now() }),
  completed_workouts: () => ({ id: uuid(), planned_id: null, treadmill: false, distance_m: null, moving_s: null, elev_gain_m: null, elev_loss_m: null, avg_pace: null, step_results: [], steps_snapshot: [], timed_results: [], volume_kg: null, rpe: null, feeling: null, note: null, pain: false, strava_status: 'skipped', strava_activity_id: null, strava_error: null, strava_description: null, created_at: now() }),
  workout_tracks: () => ({}),
  set_logs: () => ({ id: uuid(), planned: {}, reps: null, weight_kg: null, seconds: null, done: true }),
  comments: () => ({ id: uuid(), planned_id: null, created_at: now(), read_at: null }),
};

const KEYS: Record<string, string[]> = {
  weeks: ['athlete_id', 'week_start'],
  athlete_zones: ['athlete_id'],
  workout_tracks: ['completed_id'],
  coach_invites: ['code'],
};

const me = () => (db.profiles as Row[]).find((p) => p.id === userId);

/** Rows this user may read, as the database's row rules allow. */
function visible(table: string): Row[] {
  const rows = (db[table] ?? []) as Row[];
  const p = me();
  if (table === 'planned_workouts' && p?.role === 'athlete') {
    return rows.filter((w) => {
      if (w.athlete_id !== p.id) return false;
      const ws = weekStart(w.day as string);
      return (db.weeks as Row[]).some((k) => k.athlete_id === p.id && k.week_start === ws && k.published_at);
    });
  }
  if (table === 'exercises') return rows.filter((e) => e.coach_id == null || e.coach_id === userId || e.coach_id === p?.coach_id);
  return rows;
}

export function weekStart(day: string): string {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}

type Filter = (r: Row) => boolean;
const cmp = (a: unknown, b: unknown) => (a == null ? -1 : b == null ? 1 : a < b ? -1 : a > b ? 1 : 0);
const same = (a: unknown, b: unknown) => a === b || String(a) === String(b);

class Query implements PromiseLike<{ data: any; error: any; count?: number }> {
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: Row | Row[] | null = null;
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private one: 'single' | 'maybe' | null = null;
  private cols = '*';
  private returning = false;

  constructor(private table: string) {}

  select(cols = '*') {
    this.cols = cols;
    if (this.op !== 'select') this.returning = true;
    return this;
  }
  insert(v: Row | Row[]) {
    this.op = 'insert';
    this.payload = v;
    return this;
  }
  upsert(v: Row | Row[]) {
    this.op = 'upsert';
    this.payload = v;
    return this;
  }
  update(v: Row) {
    this.op = 'update';
    this.payload = v;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => same(r[c], v));
    return this;
  }
  neq(c: string, v: unknown) {
    this.filters.push((r) => !same(r[c], v));
    return this;
  }
  gt(c: string, v: unknown) {
    this.filters.push((r) => cmp(r[c], v) > 0);
    return this;
  }
  gte(c: string, v: unknown) {
    this.filters.push((r) => cmp(r[c], v) >= 0);
    return this;
  }
  lt(c: string, v: unknown) {
    this.filters.push((r) => cmp(r[c], v) < 0);
    return this;
  }
  lte(c: string, v: unknown) {
    this.filters.push((r) => cmp(r[c], v) <= 0);
    return this;
  }
  in(c: string, vs: unknown[]) {
    this.filters.push((r) => vs.some((v) => same(r[c], v)));
    return this;
  }
  is(c: string, v: unknown) {
    this.filters.push((r) => (v === null ? r[c] == null : r[c] === v));
    return this;
  }
  order(col: string, o: { ascending?: boolean } = {}) {
    this.orders.push({ col, asc: o.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  single() {
    this.one = 'single';
    return this;
  }
  maybeSingle() {
    this.one = 'maybe';
    return this;
  }

  private project(r: Row): Row {
    if (this.cols.trim() === '*') return structuredClone(r);
    const out: Row = {};
    for (const c of this.cols.split(',').map((s) => s.trim())) out[c] = structuredClone(r[c]);
    return out;
  }

  private run(): { data: any; error: any } {
    const all = (db[this.table] ??= []) as Row[];
    const match = (r: Row) => this.filters.every((f) => f(r));
    let rows: Row[];
    if (this.op === 'select') {
      rows = visible(this.table).filter(match);
    } else if (this.op === 'insert' || this.op === 'upsert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload!];
      rows = list.map((v) => {
        const keys = KEYS[this.table] ?? ['id'];
        const existing = this.op === 'upsert' ? all.find((r) => keys.every((k) => v[k] !== undefined && same(r[k], v[k]))) : undefined;
        if (existing) return Object.assign(existing, structuredClone(v));
        const row = { ...(DEFAULTS[this.table]?.() ?? {}), ...structuredClone(v) };
        all.push(row);
        if (this.table === 'completed_workouts') markDone(row);
        return row;
      });
    } else if (this.op === 'update') {
      rows = all.filter(match);
      rows.forEach((r) => Object.assign(r, structuredClone(this.payload)));
    } else {
      rows = all.filter(match);
      db[this.table] = all.filter((r) => !rows.includes(r));
    }
    if (this.op !== 'select') save();
    if (this.op !== 'select' && !this.returning) return { data: null, error: null };

    for (const o of [...this.orders].reverse()) {
      rows = [...rows].sort((a, b) => cmp(a[o.col], b[o.col]) * (o.asc ? 1 : -1));
    }
    if (this.max != null) rows = rows.slice(0, this.max);
    const out = rows.map((r) => this.project(r));
    if (this.one) {
      if (out.length === 1) return { data: out[0], error: null };
      if (!out.length && this.one === 'maybe') return { data: null, error: null };
      return { data: null, error: { message: out.length ? 'More than one row' : 'Not found', code: 'PGRST116' } };
    }
    return { data: out, error: null };
  }

  then<A = { data: any; error: any }, B = never>(
    ok?: ((v: { data: any; error: any }) => A | PromiseLike<A>) | null,
    bad?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return new Promise<{ data: any; error: any }>((resolve) => setTimeout(() => resolve(this.run()), 60)).then(ok, bad);
  }
}

/** Saving a result closes the planned workout (the database trigger does this). */
function markDone(c: Row) {
  const w = (db.planned_workouts as Row[]).find((p) => p.id === c.planned_id && p.athlete_id === c.athlete_id);
  if (!w) return;
  const cut = ((c.step_results as Row[]) ?? []).some((r) => r.cutShort);
  w.status = cut ? 'partial' : 'completed';
  w.updated_at = now();
}

const addDays = (day: string, n: number) => {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function rpc(name: string, a: Record<string, any>): { data: any; error: any } {
  const P = db.planned_workouts as Row[];
  const C = db.completed_workouts as Row[];
  switch (name) {
    case 'coach_dashboard': {
      const week = a.week as string;
      const end = addDays(week, 6);
      const today = localDay(now());
      const inWeek = (d: string) => d >= week && d <= end;
      const data = (db.profiles as Row[])
        .filter((p) => p.coach_id === userId)
        .map((p) => {
          const pw = P.filter((w) => w.athlete_id === p.id);
          const cw = C.filter((c) => c.athlete_id === p.id);
          const last = [...cw].sort((x, y) => cmp(y.started_at, x.started_at))[0];
          const done = (w: Row) => w.status === 'completed' || w.status === 'partial';
          return {
            athlete_id: p.id,
            full_name: p.full_name,
            planned_count: pw.filter((w) => inWeek(w.day as string)).length,
            done_count: pw.filter((w) => inWeek(w.day as string) && done(w)).length,
            missed_count: pw.filter((w) => inWeek(w.day as string) && w.status === 'missed').length,
            planned_meters: pw.filter((w) => inWeek(w.day as string)).reduce((s, w) => s + ((w.est_meters as number) ?? 0), 0),
            done_meters: cw.filter((c) => inWeek(localDay(c.started_at as string))).reduce((s, c) => s + ((c.distance_m as number) ?? 0), 0),
            strength_done: cw.filter((c) => c.sport !== 'run' && inWeek(localDay(c.started_at as string))).length,
            done_4w: pw.filter((w) => (w.day as string) >= addDays(week, -21) && (w.day as string) <= end && done(w)).length,
            planned_4w: pw.filter((w) => (w.day as string) >= addDays(week, -21) && (w.day as string) <= (end < today ? end : today)).length,
            last_title: last?.title ?? null,
            last_at: last?.started_at ?? null,
            last_rpe: last?.rpe ?? null,
            unread: (db.comments as Row[]).filter((m) => m.athlete_id === p.id && m.author_id === p.id && !m.read_at).length,
            pain_flag: cw.some((c) => c.pain && Date.now() - new Date(c.started_at as string).getTime() < 7 * 864e5),
            next_week_published: (db.weeks as Row[]).some((k) => k.athlete_id === p.id && k.week_start === addDays(week, 7) && k.published_at),
          };
        });
      return { data, error: null };
    }
    case 'weekly_volume': {
      const first = addDays(weekStart(localDay(now())), -7 * ((a.weeks ?? 8) - 1));
      const data = Array.from({ length: a.weeks ?? 8 }, (_, i) => {
        const ws = addDays(first, i * 7);
        const cw = C.filter((c) => c.athlete_id === a.athlete && localDay(c.started_at as string) >= ws && localDay(c.started_at as string) <= addDays(ws, 6));
        return { week_start: ws, meters: cw.reduce((s, c) => s + ((c.distance_m as number) ?? 0), 0), sessions: cw.length };
      });
      return { data, error: null };
    }
    case 'last_sets': {
      const mine = C.filter((c) => c.athlete_id === userId).sort((x, y) => cmp(y.started_at, x.started_at));
      for (const c of mine) {
        const sets = (db.set_logs as Row[]).filter((s) => s.completed_id === c.id && s.exercise_id === a.exercise && s.done);
        if (sets.length) {
          return {
            data: sets
              .sort((x, y) => cmp(x.set_index, y.set_index))
              .map((s) => ({ set_index: s.set_index, reps: s.reps, weight_kg: s.weight_kg, seconds: s.seconds, day: c.started_at })),
            error: null,
          };
        }
      }
      return { data: [], error: null };
    }
    case 'move_workout': {
      const w = P.find((x) => x.id === a.workout && x.athlete_id === userId);
      if (!w) return { data: null, error: { message: 'not found' } };
      if (!me()?.can_move_workouts) return { data: null, error: { message: 'your coach turned off moving workouts' } };
      if (w.status !== 'planned') return { data: null, error: { message: 'only planned workouts can move' } };
      if (weekStart(a.new_day) !== weekStart(w.day as string)) return { data: null, error: { message: 'workouts move only within the same week' } };
      w.moved_from = w.moved_from ?? w.day;
      w.day = a.new_day;
      save();
      return { data: null, error: null };
    }
    case 'join_coach': {
      const inv = (db.coach_invites as Row[]).find((i) => String(i.code).toUpperCase() === String(a.invite_code).trim().toUpperCase());
      const p = me();
      if (!inv || !p) return { data: null, error: { message: 'invalid code' } };
      p.coach_id = inv.coach_id;
      p.full_name = a.display_name;
      save();
      return { data: inv.coach_id, error: null };
    }
    case 'strava_connected':
      return { data: false, error: null };
    default:
      return { data: null, error: { message: `demo: ${name} is not available` } };
  }
}

const later = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 60));

export const demoClient = {
  from: (table: string) => new Query(table),
  rpc: (name: string, args: Record<string, unknown> = {}) => later(rpc(name, args)),
  auth: {
    getSession: () => later({ data: { session: session() }, error: null }),
    onAuthStateChange: (cb: Listener) => {
      listeners.add(cb);
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
    },
    signInWithOtp: () => later({ data: {}, error: null }),
    verifyOtp: () => {
      setUser(DEMO_COACH);
      return later({ data: {}, error: null });
    },
    signOut: () => {
      setUser(null);
      return later({ error: null });
    },
    startAutoRefresh: () => undefined,
    stopAutoRefresh: () => undefined,
  },
  functions: {
    invoke: (name: string) =>
      later(name === 'strava-connect' ? { data: null, error: { message: 'סטרבה לא זמינה בהדגמה' } } : { data: { ok: true, strava: 'skipped' }, error: null }),
  },
  channel: () => {
    const ch = { on: () => ch, subscribe: () => ch };
    return ch;
  },
  removeChannel: () => undefined,
};
