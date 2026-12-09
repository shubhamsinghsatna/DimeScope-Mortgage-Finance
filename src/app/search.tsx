import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { CalculatorRow } from '@/components/calculators/CalculatorCards';
import { AppText } from '@/components/ui/AppText';
import { IconButton } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Controls';
import { Icon } from '@/components/ui/Icon';
import { EmptyState } from '@/components/ui/States';
import { searchCalculators } from '@/features/search/search';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useTheme } from '@/theme/ThemeProvider';

const SUGGESTIONS = ['Mortgage', 'Refinance', 'House', 'Interest', 'Debt', 'Loan', 'Retirement', 'Savings', 'Tax', 'Budget'];

export default function SearchScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const [query, setQuery] = useState('');
  const q = useDebouncedValue(query, 120);
  const results = useMemo(() => searchCalculators(q), [q]);
  return (
    <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.primary, borderRadius: radius.pill, paddingLeft: spacing.lg }]}>
          <Icon name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder="Try refinance, car, or 401k"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search calculators"
            returnKeyType="search"
            autoCorrect={false}
            style={[typography.body, styles.flex, { color: colors.text, marginLeft: spacing.sm }]}
          />
          {query ? <IconButton icon="close" size={18} label="Clear search" color={colors.textMuted} onPress={() => setQuery('')} /> : null}
        </View>
        {!q ? <ChipGroup label="Suggestion" options={SUGGESTIONS.map((s) => ({ value: s, label: s }))} value="" onChange={setQuery} /> : null}
      </View>
      <FlatList
        data={q ? results : []}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl }}
        renderItem={({ item, index }) =>
          index === 3 ? (
            <View style={{ gap: spacing.md }}>
              <CalculatorRow calc={item} />
              <NativeAdCard />
            </View>
          ) : (
            <CalculatorRow calc={item} />
          )
        }
        ListHeaderComponent={
          q ? (
            <AppText variant="caption" color="muted" accessibilityLiveRegion="polite">
              {results.length} result{results.length === 1 ? '' : 's'}
            </AppText>
          ) : undefined
        }
        ListFooterComponent={q && results.length > 0 ? <AdBanner placement="search" /> : undefined}
        ListEmptyComponent={q ? <EmptyState icon="search" title="No calculators found" message={`Nothing matched "${q}". Try a broader word like mortgage, loan, or savings.`} /> : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { minHeight: 50, flexDirection: 'row', alignItems: 'center', borderWidth: 2 },
});
