import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { Icon, type IconName } from '@/components/ui/Icon';
import { useTheme } from '@/theme/ThemeProvider';

const tabIcon = (name: IconName) =>
  function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon name={name} size={22} color={String(color)} strokeWidth={focused ? 2.4 : 2} />;
  };

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarAllowFontScaling: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('house'), tabBarAccessibilityLabel: 'Home' }} />
      <Tabs.Screen name="mortgage" options={{ title: 'Mortgage', tabBarIcon: tabIcon('key'), tabBarAccessibilityLabel: 'Mortgage calculators' }} />
      <Tabs.Screen name="finance" options={{ title: 'Finance', tabBarIcon: tabIcon('grid'), tabBarAccessibilityLabel: 'Finance calculators' }} />
      <Tabs.Screen name="saved" options={{ title: 'Saved', tabBarIcon: tabIcon('bookmark'), tabBarAccessibilityLabel: 'Saved calculations and goals' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: tabIcon('settings'), tabBarAccessibilityLabel: 'Settings' }} />
    </Tabs>
  );
}
