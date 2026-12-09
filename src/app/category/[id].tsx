import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { calculatorsInCategory, getCategory } from '@/calculators/registry';
import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { CalculatorRow } from '@/components/calculators/CalculatorCards';
import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { ErrorState } from '@/components/ui/States';
import { useTheme } from '@/theme/ThemeProvider';

export default function CategoryRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const category = getCategory(String(id));
  if (!category) return <ErrorState title="Category not found" message="This category does not exist." />;
  const items = calculatorsInCategory(category.id);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: category.title }} />
      <AppText color="muted" style={{ paddingTop: spacing.lg }}>
        {category.description}
      </AppText>
      {items.map((c, i) => (
        <View key={c.id} style={{ gap: spacing.md }}>
          <CalculatorRow calc={c} />
          {i === 4 ? <AdBanner placement={`category-${category.id}`} /> : null}
          {i === 9 ? <NativeAdCard /> : null}
        </View>
      ))}
      {items.length <= 4 ? <AdBanner placement={`category-${category.id}`} /> : null}
    </Screen>
  );
}
