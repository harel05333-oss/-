import { router } from 'expo-router';
import { useState } from 'react';
import { Button, ErrorText, Field, Screen, T } from '../components/ui';
import { useTr } from '../lib/i18n';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';

/** A new athlete types their name and the code the coach sent them. */
export default function Join() {
  const tr = useTr();
  const { refresh, signOut } = useSession();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const join = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('join_coach', { invite_code: code, display_name: name.trim() });
    setBusy(false);
    if (error) {
      setError(error.message.includes('invalid') ? tr('הקוד לא נכון או שכבר השתמשו בו.', 'That code is wrong or already used.') : error);
      return;
    }
    await refresh();
    router.replace('/today');
  };

  return (
    <Screen>
      <T kind="title">{tr('ברוך הבא ל-TMRL', 'Welcome to TMRL')}</T>
      <T kind="muted">{tr('הכנס את השם שלך ואת הקוד שקיבלת מהמאמן.', 'Enter your name and the code your coach sent you.')}</T>
      <Field label={tr('שם מלא', 'Full name')} value={name} onChangeText={setName} autoComplete="name" />
      <Field label={tr('קוד הצטרפות', 'Invite code')} value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={8} />
      <Button title={tr('הצטרפות', 'Join')} onPress={join} loading={busy} disabled={name.trim().length < 2 || code.trim().length < 6} />
      <ErrorText error={error} />
      <Button title={tr('יציאה', 'Sign out')} kind="ghost" onPress={signOut} />
    </Screen>
  );
}
