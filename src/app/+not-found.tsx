import { Stack, router } from 'expo-router';
import { View } from 'react-native';

import { EmptyState } from '@/components/ui/States';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotFound() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState icon="search" title="Page not found" message="This screen does not exist." actionLabel="Go home" onAction={() => router.replace('/')} />
    </View>
  );
}
