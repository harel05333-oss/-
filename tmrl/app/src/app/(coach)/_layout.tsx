import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useTr } from '../../lib/i18n';
import { colors } from '../../lib/theme';

export default function CoachTabs() {
  const tr = useTr();
  const icon =
    (name: keyof typeof Ionicons.glyphMap) =>
    ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} color={color as string} size={size} />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textFaint,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: tr('מתאמנים', 'Athletes'), tabBarIcon: icon('people') }} />
      <Tabs.Screen name="library" options={{ title: tr('ספריית אימונים', 'Workouts'), tabBarIcon: icon('albums') }} />
      <Tabs.Screen name="exercises" options={{ title: tr('תרגילים', 'Exercises'), tabBarIcon: icon('barbell') }} />
      <Tabs.Screen name="settings" options={{ title: tr('הגדרות', 'Settings'), tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
