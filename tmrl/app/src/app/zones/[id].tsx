import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Card, ErrorText, Field, Loading, Row, Screen, T } from '../../components/ui';
import { formatPace, parsePace } from '../../core/format';
import type { AthleteZones, Zone } from '../../core/types';
import { thresholdFrom5k, zonesFromThreshold } from '../../core/zones';
import { loadZones, must } from '../../lib/db';
import { useTr } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';

const ZONES: Zone[] = [1, 2, 3, 4, 5];
type Texts = Record<Zone, { fast: string; slow: string }>;

function toTexts(z: AthleteZones): Texts {
  return Object.fromEntries(ZONES.map((k) => [k, { fast: formatPace(z[k].fast), slow: formatPace(z[k].slow) }])) as Texts;
}

/** The coach types each athlete's pace zones, or fills them from threshold / 5K pace. */
export default function ZonesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tr = useTr();
  const [texts, setTexts] = useState<Texts | null>(null);
  const [threshold, setThreshold] = useState('');
  const [fiveK, setFiveK] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    loadZones(id).then(({ zones, threshold: t }) => {
      setTexts(zones ? toTexts(zones) : (Object.fromEntries(ZONES.map((k) => [k, { fast: '', slow: '' }])) as Texts));
      setThreshold(t ? formatPace(t) : '');
    });
  }, [id]);

  if (!texts) return <Loading />;

  const fill = () => {
    let t = parsePace(threshold);
    const f = parsePace(fiveK);
    if (!t && f) t = thresholdFrom5k(f);
    if (!t) {
      setError(new Error(tr('הקלד קצב סף או קצב 5 ק"מ, למשל 4:30', 'Type a threshold or 5K pace, e.g. 4:30')));
      return;
    }
    setError(null);
    setThreshold(formatPace(t));
    setTexts(toTexts(zonesFromThreshold(t)));
  };

  const save = async () => {
    const zones = {} as AthleteZones;
    for (const z of ZONES) {
      const fast = parsePace(texts[z].fast);
      const slow = parsePace(texts[z].slow);
      if (!fast || !slow || fast > slow) {
        setError(new Error(tr(`Z${z}: הקלד שני קצבים, המהיר קודם (למשל 4:10 ו-4:25)`, `Z${z}: type two paces, faster first (e.g. 4:10 and 4:25)`)));
        return;
      }
      zones[z] = { fast, slow };
    }
    setSaving(true);
    setError(null);
    try {
      await must(
        supabase
          .from('athlete_zones')
          .upsert({ athlete_id: id, zones, threshold: parsePace(threshold), updated_at: new Date().toISOString() })
          .select()
          .single(),
      );
      router.back();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const set = (z: Zone, key: 'fast' | 'slow', v: string) => setTexts({ ...texts, [z]: { ...texts[z], [key]: v } });

  return (
    <Screen>
      <Card>
        <T kind="h2">{tr('מילוי אוטומטי', 'Fill automatically')}</T>
        <T kind="small">{tr('הקלד קצב סף או קצב 5 ק"מ ולחץ מלא. אפשר לתקן כל זון אחר כך.', 'Type threshold or 5K pace and press Fill. You can change any zone after.')}</T>
        <Row>
          <Field label={tr('קצב סף (לק"מ)', 'Threshold pace (/km)')} value={threshold} onChangeText={setThreshold} placeholder="4:30" keyboardType="numbers-and-punctuation" />
          <Field label={tr('או קצב 5 ק"מ', 'or 5K pace')} value={fiveK} onChangeText={setFiveK} placeholder="4:20" keyboardType="numbers-and-punctuation" />
        </Row>
        <Button kind="secondary" title={tr('מלא זונים', 'Fill zones')} onPress={fill} />
      </Card>

      <Card>
        <T kind="h2">{tr('קצבים לכל זון (מהיר – איטי)', 'Pace per zone (fast – slow)')}</T>
        {ZONES.map((z) => (
          <Row key={z}>
            <T style={{ width: 32, fontWeight: '800', color: colors.accent }}>Z{z}</T>
            <Field value={texts[z].fast} onChangeText={(v) => set(z, 'fast', v)} placeholder="4:10" keyboardType="numbers-and-punctuation" />
            <T>–</T>
            <Field value={texts[z].slow} onChangeText={(v) => set(z, 'slow', v)} placeholder="4:25" keyboardType="numbers-and-punctuation" />
          </Row>
        ))}
      </Card>
      <ErrorText error={error} />
      <Button title={tr('שמירה', 'Save')} onPress={save} loading={saving} big />
    </Screen>
  );
}
