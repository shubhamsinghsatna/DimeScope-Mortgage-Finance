import { router } from 'expo-router';
import { View } from 'react-native';

import { CATEGORIES, calculatorsInCategory } from '@/calculators/registry';
import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { CategoryCard } from '@/components/calculators/CalculatorCards';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ListRow, SectionHeader } from '@/components/ui/Controls';
import { Screen } from '@/components/ui/Screen';
import { useTheme } from '@/theme/ThemeProvider';

export default function FinanceTab() {
  const { spacing } = useTheme();
  const categories = CATEGORIES.filter((c) => c.id !== 'mortgage');
  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: spacing.md }}>
        <View style={{ flex: 1 }}>
          <AppText variant="title" accessibilityRole="header">
            Finance
          </AppText>
          <AppText color="muted">Loans, savings, retirement, income, and budgeting</AppText>
        </View>
        <IconButton icon="search" label="Search calculators" onPress={() => router.push('/search')} />
      </View>
      {categories.map((cat, i) => (
        <View key={cat.id} style={{ gap: spacing.lg }}>
          <CategoryCard category={cat} count={calculatorsInCategory(cat.id).length} />
          {i === 2 ? <NativeAdCard /> : null}
        </View>
      ))}
      <SectionHeader title="Financial planning" />
      <Card padded={false}>
        <ListRow icon="target" title="Goal dashboard" subtitle="Savings, debt payoff, emergency fund, and more" onPress={() => router.push('/planning/goals')} />
        <ListRow icon="wallet" title="Budget tracker" subtitle="Monthly income and spending with recurring entries" onPress={() => router.push('/planning/budget')} />
        <ListRow icon="scale" title="Net worth tracker" subtitle="Dated snapshots over time" onPress={() => router.push('/planning/net-worth')} />
        <ListRow icon="creditCard" title="Loan tracker" subtitle="Record payments on loans you hold" onPress={() => router.push('/planning/loans')} />
        <ListRow icon="book" title="Financial glossary" subtitle="Plain-English definitions" onPress={() => router.push('/glossary')} />
      </Card>
      <AdBanner placement="finance-tab" />
    </Screen>
  );
}
