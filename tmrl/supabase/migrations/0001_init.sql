-- TMRL database: tables, security rules and helpers.
-- Run once in a NEW Supabase project (SQL Editor), or with `supabase db push`.
--
-- Security model
--   * Row Level Security is on for every table.
--   * An athlete sees only their own rows, and only weeks the coach published.
--   * A coach sees only the athletes linked to them.
--   * Strava tokens are never readable through the API: only Edge Functions
--     (service role) touch them.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- profiles
do $$ begin
  create type public.role as enum ('coach', 'athlete');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  role               public.role not null default 'athlete',
  full_name          text not null default '' check (char_length(full_name) <= 80),
  locale             text not null default 'he' check (locale in ('he', 'en')),
  coach_id           uuid references public.profiles (id) on delete set null,
  push_token         text check (push_token is null or char_length(push_token) <= 200),
  -- Coach settings
  notify_on_complete boolean not null default true,
  -- Athlete settings (set by the coach)
  can_move_workouts  boolean not null default true,
  created_at         timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_coach_of(athlete uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = athlete and coach_id = auth.uid());
$$;

create or replace function public.is_coach()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'coach');
$$;

-- The signed-in user's coach (a function, so policies on profiles do not recurse).
create or replace function public.my_coach_id()
returns uuid language sql stable security definer set search_path = public as $$
  select coach_id from public.profiles where id = auth.uid();
$$;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (
  id = auth.uid() or public.is_coach_of(id) or id = public.my_coach_id()
);

-- Everyone edits only their own name, language and push token. Role and coach
-- links change only through the functions below.
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_update_coach on public.profiles;
create policy profiles_update_coach on public.profiles for update using (public.is_coach_of(id))
  with check (public.is_coach_of(id));

-- Runs with the caller's rights. Trusted paths (SQL editor, service role, and
-- the invite function below) pass: they have no signed-in user, or set tmrl.trusted.
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or current_setting('tmrl.trusted', true) = 'on' then
    return new;
  end if;
  if new.role is distinct from old.role then
    raise exception 'role cannot be changed here';
  end if;
  if new.coach_id is distinct from old.coach_id
     and not (auth.uid() = old.coach_id and new.coach_id is null) then
    raise exception 'coach link changes only through an invite';
  end if;
  if auth.uid() = old.id and new.can_move_workouts is distinct from old.can_move_workouts then
    raise exception 'only the coach sets this';
  end if;
  if auth.uid() <> old.id and (new.full_name, new.locale, new.push_token, new.notify_on_complete)
     is distinct from (old.full_name, old.locale, old.push_token, old.notify_on_complete) then
    raise exception 'coaches may change only athlete settings';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- A profile row for every new sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------ invites
create table if not exists public.coach_invites (
  code       text primary key default upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8)),
  coach_id   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  used_by    uuid references public.profiles (id) on delete set null,
  used_at    timestamptz
);
alter table public.coach_invites enable row level security;

drop policy if exists invites_coach on public.coach_invites;
create policy invites_coach on public.coach_invites for all
  using (coach_id = auth.uid() and public.is_coach())
  with check (coach_id = auth.uid() and public.is_coach());

-- An athlete joins a coach with a one-time code.
create or replace function public.join_coach(invite_code text, display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_coach uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if char_length(coalesce(display_name, '')) not between 2 and 80 then
    raise exception 'name must be 2-80 characters';
  end if;
  update public.coach_invites
     set used_by = auth.uid(), used_at = now()
   where code = upper(trim(invite_code)) and used_by is null
  returning coach_id into v_coach;
  if v_coach is null then raise exception 'invalid or used code'; end if;
  perform set_config('tmrl.trusted', 'on', true);
  update public.profiles
     set coach_id = v_coach, full_name = display_name, role = 'athlete'
   where id = auth.uid() and role = 'athlete';
  perform set_config('tmrl.trusted', 'off', true);
  return v_coach;
end $$;
revoke all on function public.join_coach(text, text) from public, anon;
grant execute on function public.join_coach(text, text) to authenticated;

-- -------------------------------------------------------------------- zones
-- Pace ranges in seconds per km: {"1":{"fast":380,"slow":420}, ... "5":{...}}
create table if not exists public.athlete_zones (
  athlete_id   uuid primary key references public.profiles (id) on delete cascade,
  zones        jsonb not null,
  threshold    integer check (threshold between 120 and 900),
  updated_at   timestamptz not null default now()
);
alter table public.athlete_zones enable row level security;

drop policy if exists zones_read on public.athlete_zones;
create policy zones_read on public.athlete_zones for select
  using (athlete_id = auth.uid() or public.is_coach_of(athlete_id));
drop policy if exists zones_write on public.athlete_zones;
create policy zones_write on public.athlete_zones for all
  using (public.is_coach_of(athlete_id)) with check (public.is_coach_of(athlete_id));

-- -------------------------------------------------------------- exercises
-- coach_id null = the shared starter library, readable by everyone signed in.
create table if not exists public.exercises (
  id          text primary key default gen_random_uuid()::text,
  coach_id    uuid references public.profiles (id) on delete cascade,
  name_he     text not null check (char_length(name_he) between 1 and 80),
  name_en     text not null check (char_length(name_en) between 1 and 80),
  categories  text[] not null default '{}',
  muscles     text[] not null default '{}',
  equipment   text,
  video_url   text check (video_url is null or video_url ~ '^https://'),
  image_url   text check (image_url is null or image_url ~ '^https://'),
  tips_he     text[] not null default '{}',
  tips_en     text[] not null default '{}',
  created_at  timestamptz not null default now()
);
alter table public.exercises enable row level security;

drop policy if exists exercises_read on public.exercises;
create policy exercises_read on public.exercises for select using (
  auth.uid() is not null and (
    coach_id is null or coach_id = auth.uid() or coach_id = public.my_coach_id()
  )
);
drop policy if exists exercises_write on public.exercises;
create policy exercises_write on public.exercises for all
  using (coach_id = auth.uid() and public.is_coach())
  with check (coach_id = auth.uid() and public.is_coach());

-- --------------------------------------------------------------- templates
create table if not exists public.workout_templates (
  id            uuid primary key default gen_random_uuid(),
  coach_id      uuid not null references public.profiles (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 120),
  sport         text not null check (sport in ('run', 'strength', 'mixed')),
  category      text not null,
  description   text check (char_length(description) <= 2000),
  blocks        jsonb not null default '[]',
  target_rpe    int4range,
  est_meters    integer,
  est_seconds   integer,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.workout_templates enable row level security;

drop policy if exists templates_coach on public.workout_templates;
create policy templates_coach on public.workout_templates for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.is_coach());

-- ------------------------------------------------------------------- weeks
-- A week is a draft until the coach publishes it. Weeks run Sunday-Saturday.
create table if not exists public.weeks (
  athlete_id    uuid not null references public.profiles (id) on delete cascade,
  week_start    date not null check (extract(dow from week_start) = 0),
  note          text check (char_length(note) <= 1000),
  published_at  timestamptz,
  primary key (athlete_id, week_start)
);
alter table public.weeks enable row level security;

drop policy if exists weeks_coach on public.weeks;
create policy weeks_coach on public.weeks for all
  using (public.is_coach_of(athlete_id)) with check (public.is_coach_of(athlete_id));
drop policy if exists weeks_athlete on public.weeks;
create policy weeks_athlete on public.weeks for select
  using (athlete_id = auth.uid() and published_at is not null);

create or replace function public.week_published(athlete uuid, day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.weeks
     where athlete_id = athlete
       and week_start = day - extract(dow from day)::int
       and published_at is not null
  );
$$;

-- -------------------------------------------------------- planned workouts
do $$ begin
  create type public.workout_status as enum ('planned', 'completed', 'partial', 'missed');
exception when duplicate_object then null; end $$;

create table if not exists public.planned_workouts (
  id                 uuid primary key default gen_random_uuid(),
  athlete_id         uuid not null references public.profiles (id) on delete cascade,
  day                date not null,
  position           smallint not null default 0,
  template_id        uuid references public.workout_templates (id) on delete set null,
  title              text not null check (char_length(title) between 1 and 120),
  sport              text not null check (sport in ('run', 'strength', 'mixed')),
  category           text not null,
  description        text check (char_length(description) <= 2000),
  coach_note         text check (char_length(coach_note) <= 1000),
  blocks             jsonb not null default '[]',
  target_rpe         int4range,
  est_meters         integer,
  est_seconds        integer,
  status             public.workout_status not null default 'planned',
  moved_from         date,
  missed_notified_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists planned_athlete_day on public.planned_workouts (athlete_id, day);
create index if not exists planned_open on public.planned_workouts (day) where status = 'planned';
alter table public.planned_workouts enable row level security;

drop policy if exists planned_coach on public.planned_workouts;
create policy planned_coach on public.planned_workouts for all
  using (public.is_coach_of(athlete_id)) with check (public.is_coach_of(athlete_id));

drop policy if exists planned_athlete_read on public.planned_workouts;
create policy planned_athlete_read on public.planned_workouts for select
  using (athlete_id = auth.uid() and public.week_published(athlete_id, day));

-- An athlete may move a workout to another day of the same week, if allowed.
create or replace function public.move_workout(workout uuid, new_day date)
returns void language plpgsql security definer set search_path = public as $$
declare
  w public.planned_workouts;
begin
  select * into w from public.planned_workouts where id = workout and athlete_id = auth.uid();
  if not found then raise exception 'not found'; end if;
  if not (select can_move_workouts from public.profiles where id = auth.uid()) then
    raise exception 'your coach turned off moving workouts';
  end if;
  if w.status <> 'planned' then raise exception 'only planned workouts can move'; end if;
  if new_day - extract(dow from new_day)::int <> w.day - extract(dow from w.day)::int then
    raise exception 'workouts move only within the same week';
  end if;
  update public.planned_workouts
     set day = new_day, moved_from = coalesce(moved_from, w.day), updated_at = now()
   where id = workout;
end $$;
revoke all on function public.move_workout(uuid, date) from public, anon;
grant execute on function public.move_workout(uuid, date) to authenticated;

-- ------------------------------------------------------ completed workouts
create table if not exists public.completed_workouts (
  id                 uuid primary key default gen_random_uuid(),
  planned_id         uuid unique references public.planned_workouts (id) on delete set null,
  athlete_id         uuid not null references public.profiles (id) on delete cascade,
  title              text not null,
  sport              text not null check (sport in ('run', 'strength', 'mixed')),
  started_at         timestamptz not null,
  ended_at           timestamptz not null,
  treadmill          boolean not null default false,
  distance_m         integer check (distance_m between 0 and 500000),
  moving_s           integer check (moving_s between 0 and 172800),
  elev_gain_m        integer,
  elev_loss_m        integer,
  avg_pace           integer,
  -- Per-step results: [{index,start,end,distance,seconds,gain,loss,pace,cutShort}]
  step_results       jsonb not null default '[]',
  -- The steps as they were run, with the athlete's paces at the time.
  steps_snapshot     jsonb not null default '[]',
  -- AMRAP rounds, For Time results: [{blockIndex, rounds, reps, seconds}]
  timed_results      jsonb not null default '[]',
  volume_kg          integer,
  rpe                smallint check (rpe between 1 and 10),
  feeling            smallint check (feeling between 1 and 5),
  note               text check (char_length(note) <= 2000),
  pain               boolean not null default false,
  strava_status      text not null default 'pending'
                     check (strava_status in ('pending', 'uploading', 'done', 'error', 'skipped')),
  strava_activity_id bigint,
  strava_error       text,
  strava_description text,
  created_at         timestamptz not null default now()
);
create index if not exists completed_athlete on public.completed_workouts (athlete_id, started_at desc);
alter table public.completed_workouts enable row level security;

drop policy if exists completed_read on public.completed_workouts;
create policy completed_read on public.completed_workouts for select
  using (athlete_id = auth.uid() or public.is_coach_of(athlete_id));
drop policy if exists completed_insert on public.completed_workouts;
create policy completed_insert on public.completed_workouts for insert
  with check (athlete_id = auth.uid() and (planned_id is null or exists (
    select 1 from public.planned_workouts w where w.id = planned_id and w.athlete_id = auth.uid())));
-- The athlete may fill in the effort, feeling and note after saving.
drop policy if exists completed_update on public.completed_workouts;
create policy completed_update on public.completed_workouts for update
  using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());

revoke update on public.completed_workouts from anon, authenticated;
grant update (rpe, feeling, note, pain) on public.completed_workouts to authenticated;

-- Saving a result closes the planned workout.
create or replace function public.mark_planned_done()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.planned_id is not null then
    update public.planned_workouts
       set status = case
             when exists (select 1 from jsonb_array_elements(new.step_results) r where (r->>'cutShort')::boolean)
             then 'partial'::public.workout_status else 'completed'::public.workout_status end,
           updated_at = now()
     where id = new.planned_id and athlete_id = new.athlete_id;
  end if;
  return new;
end $$;
drop trigger if exists completed_marks_planned on public.completed_workouts;
create trigger completed_marks_planned after insert on public.completed_workouts
  for each row execute function public.mark_planned_done();

-- GPS track for the coach's map and charts and the Strava file, one point per 2 s:
-- [[sec, lat, lon, alt, dist], ...]
create table if not exists public.workout_tracks (
  completed_id uuid primary key references public.completed_workouts (id) on delete cascade,
  points       jsonb not null
);
alter table public.workout_tracks enable row level security;
drop policy if exists tracks_read on public.workout_tracks;
create policy tracks_read on public.workout_tracks for select using (
  exists (select 1 from public.completed_workouts c where c.id = completed_id
          and (c.athlete_id = auth.uid() or public.is_coach_of(c.athlete_id)))
);
drop policy if exists tracks_insert on public.workout_tracks;
create policy tracks_insert on public.workout_tracks for insert with check (
  exists (select 1 from public.completed_workouts c where c.id = completed_id and c.athlete_id = auth.uid())
);

create table if not exists public.set_logs (
  id             uuid primary key default gen_random_uuid(),
  completed_id   uuid not null references public.completed_workouts (id) on delete cascade,
  exercise_id    text not null,
  block_index    smallint not null,
  exercise_index smallint not null,
  set_index      smallint not null,
  planned        jsonb not null default '{}',
  reps           smallint,
  weight_kg      numeric(6,2),
  seconds        smallint,
  done           boolean not null default true
);
create index if not exists set_logs_completed on public.set_logs (completed_id);
create index if not exists set_logs_exercise on public.set_logs (exercise_id);
alter table public.set_logs enable row level security;
drop policy if exists sets_read on public.set_logs;
create policy sets_read on public.set_logs for select using (
  exists (select 1 from public.completed_workouts c where c.id = completed_id
          and (c.athlete_id = auth.uid() or public.is_coach_of(c.athlete_id)))
);
drop policy if exists sets_insert on public.set_logs;
create policy sets_insert on public.set_logs for insert with check (
  exists (select 1 from public.completed_workouts c where c.id = completed_id and c.athlete_id = auth.uid())
);

-- The last weights an athlete lifted for an exercise ("last time: 55 kg x 8").
create or replace function public.last_sets(exercise text)
returns table (set_index smallint, reps smallint, weight_kg numeric, seconds smallint, day timestamptz)
language sql stable security definer set search_path = public as $$
  select s.set_index, s.reps, s.weight_kg, s.seconds, c.started_at
    from public.set_logs s
    join public.completed_workouts c on c.id = s.completed_id
   where s.exercise_id = exercise and c.athlete_id = auth.uid() and s.done
     and c.id = (select c2.id from public.completed_workouts c2
                   join public.set_logs s2 on s2.completed_id = c2.id
                  where c2.athlete_id = auth.uid() and s2.exercise_id = exercise
                  order by c2.started_at desc limit 1)
   order by s.set_index;
$$;
grant execute on function public.last_sets(text) to authenticated;

-- ---------------------------------------------------------------- comments
-- planned_id null = the general chat between coach and athlete.
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  athlete_id  uuid not null references public.profiles (id) on delete cascade,
  planned_id  uuid references public.planned_workouts (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index if not exists comments_thread on public.comments (athlete_id, planned_id, created_at);
alter table public.comments enable row level security;
drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select
  using (athlete_id = auth.uid() or public.is_coach_of(athlete_id));
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert with check (
  author_id = auth.uid() and (athlete_id = auth.uid() or public.is_coach_of(athlete_id))
);
-- The other side marks messages read.
drop policy if exists comments_mark_read on public.comments;
create policy comments_mark_read on public.comments for update
  using ((athlete_id = auth.uid() or public.is_coach_of(athlete_id)) and author_id <> auth.uid())
  with check ((athlete_id = auth.uid() or public.is_coach_of(athlete_id)) and author_id <> auth.uid());

-- ------------------------------------------------------------------ strava
-- Service role only: no policies, so the API cannot read the tokens.
create table if not exists public.strava_links (
  athlete_id        uuid primary key references public.profiles (id) on delete cascade,
  strava_athlete_id bigint not null,
  access_token      text not null,
  refresh_token     text not null,
  expires_at        timestamptz not null,
  scope             text,
  connected_at      timestamptz not null default now()
);
alter table public.strava_links enable row level security;

create or replace function public.strava_connected(athlete uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select (athlete = auth.uid() or public.is_coach_of(athlete))
     and exists (select 1 from public.strava_links where athlete_id = athlete);
$$;
grant execute on function public.strava_connected(uuid) to authenticated;

-- ------------------------------------------------------- missed workouts
-- Called every few minutes by the `missed-workouts` Edge Function (service role).
-- A workout is missed once its day has ended in Israel without a result.
-- Returns the workouts that just became missed, so the coach gets one push each.
create or replace function public.mark_missed()
returns table (workout_id uuid, athlete_id uuid, coach_id uuid, athlete_name text, title text, day date)
language sql volatile security definer set search_path = public as $$
  update public.planned_workouts w
     set status = 'missed', missed_notified_at = now(), updated_at = now()
    from public.profiles p
   where p.id = w.athlete_id
     and w.status = 'planned'
     and w.day < (now() at time zone 'Asia/Jerusalem')::date
     and public.week_published(w.athlete_id, w.day)
  returning w.id, w.athlete_id, p.coach_id, p.full_name, w.title, w.day;
$$;
revoke all on function public.mark_missed() from public, anon, authenticated;
grant execute on function public.mark_missed() to service_role;

-- ------------------------------------------------------------- dashboard
-- One row per athlete of the signed-in coach, for the dashboard.
create or replace function public.coach_dashboard(week date)
returns table (
  athlete_id uuid, full_name text,
  planned_count int, done_count int, missed_count int,
  planned_meters int, done_meters int, strength_done int,
  done_4w int, planned_4w int,
  last_title text, last_at timestamptz, last_rpe smallint,
  unread int, pain_flag boolean, next_week_published boolean
) language sql stable security definer set search_path = public as $$
  select p.id, p.full_name,
    (select count(*) from planned_workouts w where w.athlete_id = p.id and w.day between week and week + 6)::int,
    (select count(*) from planned_workouts w where w.athlete_id = p.id and w.day between week and week + 6 and w.status in ('completed','partial'))::int,
    (select count(*) from planned_workouts w where w.athlete_id = p.id and w.day between week and week + 6 and w.status = 'missed')::int,
    (select coalesce(sum(w.est_meters),0) from planned_workouts w where w.athlete_id = p.id and w.day between week and week + 6)::int,
    (select coalesce(sum(c.distance_m),0) from completed_workouts c where c.athlete_id = p.id
        and (c.started_at at time zone 'Asia/Jerusalem')::date between week and week + 6)::int,
    (select count(*) from completed_workouts c where c.athlete_id = p.id and c.sport <> 'run'
        and (c.started_at at time zone 'Asia/Jerusalem')::date between week and week + 6)::int,
    (select count(*) from planned_workouts w where w.athlete_id = p.id and w.day between week - 21 and week + 6 and w.status in ('completed','partial'))::int,
    (select count(*) from planned_workouts w where w.athlete_id = p.id and w.day between week - 21 and least(week + 6, (now() at time zone 'Asia/Jerusalem')::date))::int,
    l.title, l.started_at, l.rpe,
    (select count(*) from comments m where m.athlete_id = p.id and m.author_id = p.id and m.read_at is null)::int,
    exists (select 1 from completed_workouts c where c.athlete_id = p.id and c.pain and c.started_at > now() - interval '7 days'),
    exists (select 1 from weeks k where k.athlete_id = p.id and k.week_start = week + 7 and k.published_at is not null)
  from profiles p
  left join lateral (
    select c.title, c.started_at, c.rpe from completed_workouts c
     where c.athlete_id = p.id order by c.started_at desc limit 1
  ) l on true
  where p.coach_id = auth.uid() and public.is_coach();
$$;
grant execute on function public.coach_dashboard(date) to authenticated;

-- Weekly distance for the last 8 weeks, for the trend chart.
create or replace function public.weekly_volume(athlete uuid, weeks int default 8)
returns table (week_start date, meters int, sessions int)
language sql stable security definer set search_path = public as $$
  with w as (
    select (d::date - extract(dow from d)::int) as ws
      from generate_series(
        ((now() at time zone 'Asia/Jerusalem')::date - (weeks - 1) * 7),
        (now() at time zone 'Asia/Jerusalem')::date, interval '7 days') d
  )
  select w.ws,
    coalesce((select sum(c.distance_m) from completed_workouts c where c.athlete_id = athlete
       and (c.started_at at time zone 'Asia/Jerusalem')::date between w.ws and w.ws + 6), 0)::int,
    coalesce((select count(*) from completed_workouts c where c.athlete_id = athlete
       and (c.started_at at time zone 'Asia/Jerusalem')::date between w.ws and w.ws + 6), 0)::int
  from w
  where athlete = auth.uid() or public.is_coach_of(athlete)
  order by w.ws;
$$;
grant execute on function public.weekly_volume(uuid, int) to authenticated;

-- Live chat: new comments are pushed to open screens.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.comments;
  end if;
exception when duplicate_object then null; end $$;
