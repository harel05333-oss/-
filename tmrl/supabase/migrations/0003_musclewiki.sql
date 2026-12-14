-- Exercise videos from MuscleWiki (one studio, same look for every exercise).
-- musclewiki_id links our exercise to theirs; the coach can correct it in the app.
-- musclewiki_videos caches their video links so each view doesn't cost an API call.
alter table public.exercises add column if not exists musclewiki_id integer;
alter table public.exercises add column if not exists musclewiki_name text;
alter table public.exercises add column if not exists musclewiki_videos jsonb;
