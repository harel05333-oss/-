import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Button, ErrorText, Field, Screen, T } from '../components/ui';
import { useTr } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { colors, space } from '../lib/theme';

/**
 * Sign in with a 6-digit code sent by email: no passwords to forget,
 * and no links that have to open inside the app.
 */
export default function SignIn() {
  const tr = useTr();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() });
    setBusy(false);
    if (error) setError(error);
    else setSent(true);
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError(error);
    else router.replace('/');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ marginTop: 80, gap: space.lg }}>
          <T kind="big" style={{ color: colors.accent, letterSpacing: 4 }}>
            TMRL
          </T>
          <T kind="muted">{tr('האימונים שלך, בטלפון.', 'Your training, on your phone.')}</T>
          <Field
            label={tr('אימייל', 'Email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            editable={!sent}
          />
          {sent ? (
            <>
              <T kind="muted">{tr('שלחנו קוד בן 6 ספרות למייל.', 'We emailed you a 6-digit code.')}</T>
              <Field
                label={tr('קוד', 'Code')}
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
              />
              <Button title={tr('כניסה', 'Sign in')} onPress={verify} loading={busy} disabled={code.trim().length < 6} />
              <Button title={tr('שינוי אימייל', 'Change email')} kind="ghost" onPress={() => setSent(false)} />
            </>
          ) : (
            <Button title={tr('שלח לי קוד', 'Email me a code')} onPress={send} loading={busy} disabled={!email.includes('@')} />
          )}
          <ErrorText error={error} />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
