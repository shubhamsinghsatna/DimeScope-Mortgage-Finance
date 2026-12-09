import { router } from 'expo-router';
import { View } from 'react-native';

import { calculatorsInCategory } from '@/calculators/registry';
import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { CalculatorRow } from '@/components/calculators/CalculatorCards';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/Controls';
import { Screen } from '@/components/ui/Screen';
import { useTheme } from '@/theme/ThemeProvider';

const GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Payments & payoff', ids: ['mortgage', 'amortization', 'extra-payments', 'biweekly'] },
  { title: 'Buying a home', ids: ['affordability', 'down-payment', 'closing-costs', 'pmi', 'rent-vs-buy'] },
  { title: 'Loan options', ids: ['refinance', 'mortgage-comparison', 'points', 'arm', 'interest-only'] },
  { title: 'Equity & real estate', ids: ['home-equity', 'heloc', 'sale-proceeds', 'rental-property'] },
];

export default function MortgageTab() {
  const { spacing } = useTheme();
  const all = calculatorsInCategory('mortgage');
  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: spacing.md }}>
        <View style={{ flex: 1 }}>
          <AppText variant="title" accessibilityRole="header">
            Mortgage & Home
          </AppText>
          <AppText color="muted">{all.length} calculators for buying, financing, and owning a home</AppText>
        </View>
        <IconButton icon="search" label="Search calculators" onPress={() => router.push('/search')} />
      </View>
      {GROUPS.map((g, gi) => (
        <View key={g.title} style={{ gap: spacing.sm }}>
          <SectionHeader title={g.title} />
          {g.ids.map((id) => {
            const c = all.find((x) => x.id === id);
            return c ? <CalculatorRow key={id} calc={c} /> : null;
          })}
          {gi === 1 ? <AdBanner placement="mortgage-tab" /> : null}
          {gi === GROUPS.length - 1 ? <NativeAdCard /> : null}
        </View>
      ))}
    </Screen>
  );
}
