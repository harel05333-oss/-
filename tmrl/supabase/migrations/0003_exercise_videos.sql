-- Exercise videos from the free Precision Nutrition Exercise Video Library
-- (precisionnutrition.com/video-exercise-library): one studio, two demonstrators.
-- Craig (men) is used here; Jen (women) is in the same library. Links only: the
-- videos stay on Vimeo and play in the app through Vimeo's embedded player.
-- Exercises missing from that library keep video_url null; the coach can paste any
-- YouTube or Vimeo link in the app.

update public.exercises set video_url = 'https://vimeo.com/121830733' where id = 'back-squat' and coach_id is null;  -- Barbell Back Squat (Jen: https://vimeo.com/111036346)
update public.exercises set video_url = 'https://vimeo.com/121853329' where id = 'goblet-squat' and coach_id is null;  -- Goblet Squat (Jen: https://vimeo.com/111129796)
update public.exercises set video_url = 'https://vimeo.com/121835357' where id = 'romanian-deadlift' and coach_id is null;  -- Barbell Romanian Deadlift (Jen: https://vimeo.com/111043979)
update public.exercises set video_url = 'https://vimeo.com/121834063' where id = 'deadlift' and coach_id is null;  -- Barbell Deadlift (Jen: https://vimeo.com/111040676)
update public.exercises set video_url = 'https://vimeo.com/124064962' where id = 'walking-lunge' and coach_id is null;  -- Walking Dumbbell Lunge (Jen: https://vimeo.com/112074203)
update public.exercises set video_url = 'https://vimeo.com/122681423' where id = 'bulgarian-split-squat' and coach_id is null;  -- Rear-Foot-Elevated Dumbbell Split Squat (Jen: https://vimeo.com/111473746)
update public.exercises set video_url = 'https://vimeo.com/121851960' where id = 'step-up' and coach_id is null;  -- Dumbbell Step-Up (Jen: https://vimeo.com/111125511)
update public.exercises set video_url = 'https://vimeo.com/121834950' where id = 'hip-thrust' and coach_id is null;  -- Barbell Hip Thrust (Jen: https://vimeo.com/111043384)
update public.exercises set video_url = 'https://vimeo.com/123358261' where id = 'single-leg-deadlift' and coach_id is null;  -- Single-Leg Dumbbell Romanian Deadlift (Jen: https://vimeo.com/111545574)
update public.exercises set video_url = 'https://vimeo.com/122357903' where id = 'push-up' and coach_id is null;  -- Pushup (Jen: https://vimeo.com/111472871)
update public.exercises set video_url = 'https://vimeo.com/121830736' where id = 'bench-press' and coach_id is null;  -- Barbell Bench Press (Jen: https://vimeo.com/111040669)
update public.exercises set video_url = 'https://vimeo.com/123132865' where id = 'db-row' and coach_id is null;  -- Single-Arm Dumbbell Row (Jen: https://vimeo.com/111525385)
update public.exercises set video_url = 'https://vimeo.com/122357901' where id = 'pull-up' and coach_id is null;  -- Pull-Up (Jen: https://vimeo.com/111472867)
update public.exercises set video_url = 'https://vimeo.com/123731531' where id = 'overhead-press' and coach_id is null;  -- Standing Barbell Overhead Press (Jen: https://vimeo.com/111551973)
update public.exercises set video_url = 'https://vimeo.com/122355869' where id = 'plank' and coach_id is null;  -- Plank (Jen: https://vimeo.com/111471004)
update public.exercises set video_url = 'https://vimeo.com/122797100' where id = 'side-plank' and coach_id is null;  -- Side Plank (Jen: https://vimeo.com/111522888)
update public.exercises set video_url = 'https://vimeo.com/121850313' where id = 'dead-bug' and coach_id is null;  -- Dead Bug (Jen: https://vimeo.com/111109110)
update public.exercises set video_url = 'https://vimeo.com/122354416' where id = 'pallof-press' and coach_id is null;  -- Pallof Press (Jen: https://vimeo.com/111469204)
update public.exercises set video_url = 'https://vimeo.com/121835945' where id = 'bird-dog' and coach_id is null;  -- Bird Dog (Jen: https://vimeo.com/111048715)
update public.exercises set video_url = 'https://vimeo.com/122797365' where id = 'clamshell' and coach_id is null;  -- Side-Lying Clam Shell (Jen: https://vimeo.com/111523242)
update public.exercises set video_url = 'https://vimeo.com/124411705' where id = 'band-walk' and coach_id is null;  -- X-Band Walk (Jen: https://vimeo.com/112089801)
update public.exercises set video_url = 'https://vimeo.com/124408102' where id = 'ankle-mobility' and coach_id is null;  -- Wall Ankle Mobilization (Jen: https://vimeo.com/112084180)
update public.exercises set video_url = 'https://vimeo.com/124064965' where id = 'farmers-carry' and coach_id is null;  -- Walking Farmer's Carry (Jen: https://vimeo.com/112074204)
