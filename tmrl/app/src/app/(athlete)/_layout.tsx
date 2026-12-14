import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useTr } from '../../lib/i18n';
import { colors } from '../../lib/theme';

export default function AthleteTabs() {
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
      <Tabs.Screen name="today" options={{ title: tr('היום', 'Today'), tabBarIcon: icon('flash') }} />
      <Tabs.Screen name="week" options={{ title: tr('השבוע', 'Week'), tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="messages" options={{ title: tr('המאמן', 'Coach'), tabBarIcon: icon('chatbubbles') }} />
      <Tabs.Screen name="me" options={{ title: tr('אני', 'Me'), tabBarIcon: icon('person') }} />
    </Tabs>
  );
}
