import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Button, ErrorText, Field, Screen, T } from '../components/ui';
import { useTr } from '../lib/i18n';
import { demo, supabase } from '../lib/supabase';
import { colors, space } from '../lib/theme';

/**
 * Sign in with a 6-digit code sent by email: no passwords to forget,
 * and no links that have to open inside the app.
 */
export default function SignIn() {
  return demo ? <DemoSignIn /> : <EmailSignIn />;
}

/** Demo build: pick whose app to look at. */
function DemoSignIn() {
  const tr = useTr();
  // Loaded only in the demo build.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const d = require('../lib/demo/client') as typeof import('../lib/demo/client');
  const people = d.demoPeople();
  const go = (id: string) => {
    d.demoSignIn(id);
    router.replace('/');
  };
  return (
    <Screen>
      <View style={{ marginTop: 48, gap: space.md }}>
        <T kind="big" style={{ color: colors.accent, letterSpacing: 4 }}>
          TMRL
        </T>
        <T kind="muted">{tr('גרסת הדגמה עם נתונים לדוגמה. בחר איך להיכנס:', 'Demo with sample data. Choose who to be:')}</T>
        {people
          .filter((p) => p.role === 'coach')
          .map((p) => (
            <Button key={p.id} title={tr(`כניסה כמאמן (${p.name})`, `Sign in as the coach (${p.name})`)} onPress={() => go(p.id)} />
          ))}
        <T kind="h2">{tr('או כמתאמן:', 'Or as an athlete:')}</T>
        {people
          .filter((p) => p.role === 'athlete')
          .map((p) => (
            <Button key={p.id} kind="secondary" title={p.name} onPress={() => go(p.id)} />
          ))}
        <Button
          kind="ghost"
          title={tr('איפוס נתוני ההדגמה', 'Reset the demo data')}
          onPress={() => {
            d.resetDemo();
            router.replace('/sign-in');
          }}
        />
      </View>
    </Screen>
  );
}

function EmailSignIn() {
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
