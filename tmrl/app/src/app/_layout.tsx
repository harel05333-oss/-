import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { applyDirection, deviceLocale, LocaleProvider } from '../lib/i18n';
import { SessionProvider, useSession } from '../lib/session';
import { colors } from '../lib/theme';
// Registers the background GPS task before anything else runs.
import '../lib/run/location';

function Inner() {
  const { profile } = useSession();
  const locale = profile?.locale ?? deviceLocale();
  useEffect(() => {
    applyDirection(locale);
  }, [locale]);

  // Tapping a notification opens the right screen.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const d = r.notification.request.content.data as Record<string, string | undefined>;
      if (d.type === 'completed' && d.completed_id) router.push(`/result/${d.completed_id}`);
      else if ((d.type === 'missed' || d.type === 'moved') && d.athlete_id) router.push(`/athlete/${d.athlete_id}`);
      else if (d.type === 'comment' && d.planned_id) router.push(`/workout/${d.planned_id}`);
      else if (d.type === 'comment' && d.athlete_id) router.push(`/chat/${d.athlete_id}`);
      else if (d.type === 'week') router.push('/week');
    });
    return () => sub.remove();
  }, []);

  const he = locale === 'he';
  return (
    <LocaleProvider locale={locale}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="join" options={{ title: he ? 'הצטרפות' : 'Join' }} />
        <Stack.Screen name="(athlete)" options={{ headerShown: false }} />
        <Stack.Screen name="(coach)" options={{ headerShown: false }} />
        <Stack.Screen name="run/[id]" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="strength/[id]" options={{ title: he ? 'אימון כוח' : 'Strength', gestureEnabled: false }} />
        <Stack.Screen name="finish/[id]" options={{ title: he ? 'סיום אימון' : 'Workout done', headerBackVisible: false, gestureEnabled: false }} />
        <Stack.Screen name="workout/[id]" options={{ title: he ? 'אימון' : 'Workout' }} />
        <Stack.Screen name="result/[id]" options={{ title: he ? 'סיכום אימון' : 'Workout summary' }} />
        <Stack.Screen name="exercise/[id]" options={{ title: he ? 'תרגיל' : 'Exercise' }} />
        <Stack.Screen name="athlete/[id]" options={{ title: he ? 'מתאמן' : 'Athlete' }} />
        <Stack.Screen name="zones/[id]" options={{ title: he ? 'זונים' : 'Zones' }} />
        <Stack.Screen name="builder" options={{ title: he ? 'בניית אימון' : 'Workout builder' }} />
        <Stack.Screen name="chat/[id]" options={{ title: he ? "צ'אט" : 'Chat' }} />
        <Stack.Screen name="exercise-edit" options={{ title: he ? 'עריכת תרגיל' : 'Edit exercise' }} />
      </Stack>
    </LocaleProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <Inner />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
