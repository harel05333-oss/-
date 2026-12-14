import { useState } from 'react';
import { Alert, Switch } from 'react-native';
import { Button, Card, Choice, ErrorText, Field, Row, Screen, T } from '../../components/ui';
import { must } from '../../lib/db';
import { useTr } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';

export default function Settings() {
  const tr = useTr();
  const { profile, refresh, signOut } = useSession();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [error, setError] = useState<unknown>(null);

  const update = async (patch: Record<string, unknown>) => {
    if (!profile) return;
    setError(null);
    try {
      await must(supabase.from('profiles').update(patch).eq('id', profile.id).select('id').single());
      await refresh();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <Screen>
      <Field label={tr('השם שלך', 'Your name')} value={name} onChangeText={setName} onBlur={() => name.trim().length >= 2 && update({ full_name: name.trim() })} />

      <Card>
        <T kind="h2">{tr('התראות', 'Notifications')}</T>
        <T kind="muted">{tr('התראה על אימון שפוספס נשלחת תמיד, מיד בסוף היום.', 'A missed-workout alert is always sent, right at the end of the day.')}</T>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ flex: 1 }}>{tr('התראה על כל אימון שהושלם', 'Alert on every completed workout')}</T>
          <Switch value={profile?.notify_on_complete ?? true} onValueChange={(v) => update({ notify_on_complete: v })} />
        </Row>
        <T kind="small" style={{ color: profile?.push_token ? colors.good : colors.warn }}>
          {profile?.push_token
            ? tr('✓ המכשיר הזה רשום להתראות', '✓ This device gets notifications')
            : tr('המכשיר לא רשום להתראות. אשר התראות בהגדרות הטלפון.', 'This device is not registered. Allow notifications in phone settings.')}
        </T>
      </Card>

      <Card>
        <T kind="h2">{tr('שפה', 'Language')}</T>
        <Choice
          options={[
            { value: 'he', label: 'עברית' },
            { value: 'en', label: 'English' },
          ]}
          value={profile?.locale ?? 'he'}
          onChange={async (v) => {
            if (v === profile?.locale) return;
            await update({ locale: v });
            Alert.alert(tr('השפה שונתה', 'Language changed'), tr('סגור ופתח את האפליקציה כדי שהכיוון יתעדכן.', 'Close and reopen the app to update the layout direction.'));
          }}
        />
      </Card>
      <ErrorText error={error} />
      <Button title={tr('יציאה', 'Sign out')} kind="ghost" onPress={signOut} />
    </Screen>
  );
}
