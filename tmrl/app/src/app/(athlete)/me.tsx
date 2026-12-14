import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { Button, Card, Choice, ErrorText, Row, Screen, T } from '../../components/ui';
import { formatPace } from '../../core/format';
import type { AthleteZones, Zone } from '../../core/types';
import { loadZones } from '../../lib/db';
import { useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { connectStrava } from '../../lib/strava';
import { callFunction, supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';

export default function Me() {
  const tr = useTr();
  const { profile, refresh, signOut } = useSession();
  const [strava, setStrava] = useState<boolean | null>(null);
  const [zones, setZones] = useState<AthleteZones | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase.rpc('strava_connected', { athlete: profile.id });
    setStrava(Boolean(data));
    setZones((await loadZones(profile.id)).zones);
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const toggleStrava = async () => {
    setBusy(true);
    setError(null);
    try {
      if (strava) await callFunction('strava-connect', { disconnect: true });
      else await connectStrava();
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const setLocale = async (locale: 'he' | 'en') => {
    if (!profile || locale === profile.locale) return;
    await supabase.from('profiles').update({ locale }).eq('id', profile.id);
    await refresh();
    Alert.alert(tr('השפה שונתה', 'Language changed'), tr('סגור ופתח את האפליקציה כדי שהכיוון יתעדכן.', 'Close and reopen the app to update the layout direction.'));
  };

  return (
    <Screen>
      <T kind="title">{profile?.full_name}</T>

      <Card>
        <T kind="h2">Strava</T>
        <T kind="muted">
          {strava
            ? tr('מחובר. כל אימון יעלה לסטראבה אוטומטית.', 'Connected. Every workout goes to Strava automatically.')
            : tr('חבר את סטראבה כדי שהאימונים יעלו לשם אוטומטית.', 'Connect Strava so your workouts go there automatically.')}
        </T>
        <Button
          title={strava ? tr('ניתוק', 'Disconnect') : tr('חיבור לסטראבה', 'Connect Strava')}
          kind={strava ? 'ghost' : 'primary'}
          style={strava ? undefined : { backgroundColor: '#fc4c02' }}
          onPress={toggleStrava}
          loading={busy || strava === null}
        />
        <ErrorText error={error} />
      </Card>

      <Card>
        <T kind="h2">{tr('הזונים שלי', 'My zones')}</T>
        {zones ? (
          ([1, 2, 3, 4, 5] as Zone[]).map((z) => (
            <Row key={z} style={{ justifyContent: 'space-between' }}>
              <T style={{ fontWeight: '700' }}>Z{z}</T>
              <T style={{ fontVariant: ['tabular-nums'] }}>
                {formatPace(zones[z].fast)}–{formatPace(zones[z].slow)} {tr('לק"מ', '/km')}
              </T>
            </Row>
          ))
        ) : (
          <T kind="muted">{tr('המאמן עוד לא מילא את הזונים שלך.', "Your coach hasn't set your zones yet.")}</T>
        )}
      </Card>

      <Card>
        <T kind="h2">{tr('שפה', 'Language')}</T>
        <Choice
          options={[
            { value: 'he', label: 'עברית' },
            { value: 'en', label: 'English' },
          ]}
          value={profile?.locale ?? 'he'}
          onChange={(v) => setLocale(v as 'he' | 'en')}
        />
      </Card>

      <Button title={tr('יציאה', 'Sign out')} kind="ghost" onPress={signOut} />
      <T kind="small" style={{ color: colors.textFaint, textAlign: 'center' }}>
        TMRL
      </T>
    </Screen>
  );
}
