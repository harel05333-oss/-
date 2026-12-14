import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { NumInput } from '../components/builder-parts';
import { Button, Card, Chip, ErrorText, Field, Loading, Row, Screen, T, styles } from '../components/ui';
import type { Exercise } from '../core/types';
import { CATEGORY_NAMES, EXERCISE_CATEGORIES } from '../lib/categories';
import { loadExercises, must } from '../lib/db';
import { useLocale, useTr } from '../lib/i18n';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const list = (s: string) => s.split(',').map((l) => l.trim()).filter(Boolean);

/**
 * Create or edit an exercise. A shared starter exercise can't be changed,
 * so saving one makes the coach's own copy.
 */
export default function ExerciseEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const tr = useTr();
  const locale = useLocale();
  const { profile } = useSession();
  const [loaded, setLoaded] = useState(!id);
  const [shared, setShared] = useState(false);
  const [f, setF] = useState({ name_he: '', name_en: '', muscles: '', equipment: '', video_url: '', image_url: '', tips_he: '', tips_en: '' });
  const [cats, setCats] = useState<string[]>([]);
  const [mwId, setMwId] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!id) return;
    loadExercises().then((m) => {
      const e = m.get(id);
      if (e) {
        setShared(!e.coach_id);
        setF({
          name_he: e.name_he,
          name_en: e.name_en,
          muscles: e.muscles.join(', '),
          equipment: e.equipment ?? '',
          video_url: e.video_url ?? '',
          image_url: e.image_url ?? '',
          tips_he: e.tips_he.join('\n'),
          tips_en: e.tips_en.join('\n'),
        });
        setCats(e.categories);
        setMwId(e.musclewiki_id ?? undefined);
      }
      setLoaded(true);
    });
  }, [id]);

  if (!loaded) return <Loading />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const save = async () => {
    if (!profile) return;
    const url = (u: string) => u.trim() || null;
    for (const u of [f.video_url, f.image_url]) {
      if (u.trim() && !u.trim().startsWith('https://')) {
        setError(new Error(tr('קישור חייב להתחיל ב-https://', 'Links must start with https://')));
        return;
      }
    }
    if (!f.name_he.trim() && !f.name_en.trim()) {
      setError(new Error(tr('צריך שם לתרגיל', 'The exercise needs a name')));
      return;
    }
    const row = {
      coach_id: profile.id,
      name_he: f.name_he.trim() || f.name_en.trim(),
      name_en: f.name_en.trim() || f.name_he.trim(),
      categories: cats,
      muscles: list(f.muscles),
      equipment: f.equipment.trim() || null,
      video_url: url(f.video_url),
      image_url: url(f.image_url),
      tips_he: lines(f.tips_he),
      tips_en: lines(f.tips_en),
      musclewiki_id: mwId ?? null,
    } satisfies Omit<Exercise, 'id'>;
    setSaving(true);
    setError(null);
    try {
      let savedId = id;
      if (id && !shared) await must(supabase.from('exercises').update(row).eq('id', id).select('id').single());
      else savedId = ((await must(supabase.from('exercises').insert(row).select('id').single())) as { id: string }).id;
      await loadExercises(true);
      router.replace(`/exercise/${savedId}`);
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!id) return;
    setSaving(true);
    try {
      await must(supabase.from('exercises').delete().eq('id', id).select('id'));
      await loadExercises(true);
      router.dismissTo('/exercises');
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  };

  return (
    <Screen>
      {shared ? (
        <Card>
          <T kind="small">
            {tr('זה תרגיל מספריית הבסיס. השמירה תיצור עותק שלך, שרק אתה והמתאמנים שלך רואים.', "This is a starter exercise. Saving creates your own copy, seen only by you and your athletes.")}
          </T>
        </Card>
      ) : null}
      <Field label="שם בעברית" value={f.name_he} onChangeText={set('name_he')} />
      <Field label="Name in English" value={f.name_en} onChangeText={set('name_en')} />
      <T kind="small">{tr('קטגוריות', 'Categories')}</T>
      <Row style={styles.wrap}>
        {EXERCISE_CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={CATEGORY_NAMES[c][locale]}
            selected={cats.includes(c)}
            onPress={() => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])}
          />
        ))}
      </Row>
      <Field label={tr('שרירים (מופרדים בפסיק)', 'Muscles (comma separated)')} value={f.muscles} onChangeText={set('muscles')} />
      <Field label={tr('ציוד', 'Equipment')} value={f.equipment} onChangeText={set('equipment')} />
      <Field
        label={tr('קישור לסרטון (mp4 מתנגן בתוך האפליקציה, יוטיוב נפתח בדפדפן)', 'Video link (mp4 plays in the app, YouTube opens the browser)')}
        value={f.video_url}
        onChangeText={set('video_url')}
        autoCapitalize="none"
        keyboardType="url"
      />
      <Row>
        <NumInput label={tr('מספר תרגיל ב-MuscleWiki', 'MuscleWiki exercise number')} value={mwId} onChange={setMwId} width={200} />
      </Row>
      <T kind="small">
        {tr('נמלא אוטומטית ב"חבר סרטונים". אם הסרטון לא נכון, אפשר לתקן את המספר כאן.', 'Filled by "Link videos". If the video is wrong, fix the number here.')}
      </T>
      <Field label={tr('קישור לתמונה', 'Image link')} value={f.image_url} onChangeText={set('image_url')} autoCapitalize="none" keyboardType="url" />
      <Field label={tr('דגשים בעברית (שורה לכל דגש)', 'Tips in Hebrew (one per line)')} value={f.tips_he} onChangeText={set('tips_he')} multiline />
      <Field label={tr('דגשים באנגלית (שורה לכל דגש)', 'Tips in English (one per line)')} value={f.tips_en} onChangeText={set('tips_en')} multiline />
      <ErrorText error={error} />
      <Button title={tr('שמירה', 'Save')} onPress={save} loading={saving} big />
      {id && !shared ? <Button kind="danger" title={tr('מחיקת תרגיל', 'Delete exercise')} onPress={remove} disabled={saving} /> : null}
    </Screen>
  );
}
