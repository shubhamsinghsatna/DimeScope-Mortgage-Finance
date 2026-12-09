import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { CALCULATORS, CATEGORIES, QUICK_ACCESS_IDS, calculatorsInCategory, getCalculator, popularCalculators } from '@/calculators/registry';
import type { AnyCalculator } from '@/calculators/types';
import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { CalculatorTile, openCalculator } from '@/components/calculators/CalculatorCards';
import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ListRow, SectionHeader } from '@/components/ui/Controls';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { type SavedCalculation, listSaved } from '@/database/repositories/savedCalculations';
import { formatValue } from '@/domain/formatting/format';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

function TileGrid({ items }: { items: AnyCalculator[] }) {
  const { width } = useWindowDimensions();
  const { spacing } = useTheme();
  const columns = width >= 600 ? 4 : 3;
  const tileWidth = (Math.min(width, 900) - spacing.lg * 2 - spacing.sm * (columns - 1)) / columns;
  return (
    <View style={[styles.grid, { gap: spacing.sm }]}>
      {items.map((c) => (
        <CalculatorTile key={c.id} calc={c} width={tileWidth} />
      ))}
    </View>
  );
}

function HorizontalList({ items }: { items: AnyCalculator[] }) {
  const { spacing } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {items.map((c) => (
        <CalculatorTile key={c.id} calc={c} width={120} />
      ))}
    </ScrollView>
  );
}

export default function HomeScreen() {
  const { colors, spacing, radius } = useTheme();
  const recents = useAppStore((s) => s.recents);
  const favorites = useAppStore((s) => s.favorites);
  const frequent = useAppStore((s) => s.frequent);
  const revision = useAppStore((s) => s.dataRevision);
  const refreshUsage = useAppStore((s) => s.refreshUsage);
  const [important, setImportant] = useState<SavedCalculation[]>([]);

  useFocusEffect(
    useCallback(() => {
      void refreshUsage();
      listSaved({ limit: 3 })
        .then(setImportant)
        .catch(() => setImportant([]));
    }, [refreshUsage, revision]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const pick = (ids: string[]) => ids.map(getCalculator).filter((c): c is AnyCalculator => !!c);
  const quick = pick(QUICK_ACCESS_IDS);
  const favoriteCalcs = pick(favorites);
  const recentCalcs = pick(recents);
  const frequentCalcs = pick(frequent).filter((c) => !QUICK_ACCESS_IDS.includes(c.id));

  return (
    <Screen edges={['top']}>
      <View style={[styles.header, { paddingTop: spacing.md }]}>
        <Image source={require('../../../assets/icon.png')} style={[styles.logo, { borderRadius: radius.sm }]} accessibilityIgnoresInvertColors accessible={false} />
        <View style={styles.flex}>
          <AppText variant="caption" color="muted">
            {greeting()}
          </AppText>
          <AppText variant="title" accessibilityRole="header">
            DimeScope
          </AppText>
        </View>
        <IconButton icon="search" label="Search calculators" onPress={() => router.push('/search')} />
        <IconButton icon="settings" label="Settings" onPress={() => router.navigate('/settings')} />
      </View>

      <Pressable
        onPress={() => router.push('/search')}
        accessibilityRole="search"
        accessibilityLabel="Search calculators"
        style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, gap: spacing.sm }]}
      >
        <Icon name="search" size={18} color={colors.textMuted} />
        <AppText color="muted">Search {CALCULATORS.length} calculators…</AppText>
      </Pressable>

      <View style={[styles.hero, { backgroundColor: colors.heroGradientStart, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.md }]}>
        <AppText variant="title" style={{ color: colors.onPrimary }}>
          Make Smarter Financial Decisions
        </AppText>
        <AppText style={{ color: colors.onPrimary, opacity: 0.9 }}>Private, offline calculators for mortgages, loans, savings, and more. Your data stays on your device.</AppText>
        <Pressable
          onPress={() => openCalculator('mortgage')}
          accessibilityRole="button"
          accessibilityLabel="Calculate your mortgage payment"
          style={({ pressed }) => [styles.heroCta, { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: spacing.md, opacity: pressed ? 0.9 : 1 }]}
        >
          <View style={[styles.heroIcon, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
            <Icon name="house" size={22} color={colors.primary} />
          </View>
          <View style={styles.flex}>
            <AppText variant="bodyStrong">Calculate Your Mortgage Payment</AppText>
            <AppText variant="caption" color="muted">
              Principal, interest, taxes, insurance & PMI
            </AppText>
          </View>
          <Icon name="chevronRight" size={20} color={colors.primary} />
        </Pressable>
      </View>

      <SectionHeader title="Quick access" />
      <TileGrid items={quick} />

      {favoriteCalcs.length ? (
        <>
          <SectionHeader title="Favorites" />
          <HorizontalList items={favoriteCalcs} />
        </>
      ) : null}

      {recentCalcs.length ? (
        <>
          <SectionHeader title="Recently used" />
          <HorizontalList items={recentCalcs} />
        </>
      ) : null}

      {frequentCalcs.length >= 2 ? (
        <>
          <SectionHeader title="Frequently used" />
          <HorizontalList items={frequentCalcs} />
        </>
      ) : null}

      {important.length ? (
        <>
          <SectionHeader title="Saved calculations" actionLabel="See all" onAction={() => router.navigate('/saved')} />
          <Card padded={false}>
            {important.map((s) => {
              const calc = getCalculator(s.calculatorId);
              const p = s.resultSnapshot.primary;
              return (
                <ListRow
                  key={s.id}
                  icon={calc?.icon ?? 'calculator'}
                  title={s.name}
                  subtitle={`${calc?.shortTitle ?? 'Calculator'}${p ? ` · ${p.label}: ${typeof p.value === 'number' ? formatValue(p.value, p.format as never) : p.value}` : ''}`}
                  onPress={() => openCalculator(s.calculatorId, s.id)}
                />
              );
            })}
          </Card>
        </>
      ) : null}

      <AdBanner placement="home" />

      <SectionHeader title="Popular calculators" />
      <TileGrid items={popularCalculators().filter((c) => !QUICK_ACCESS_IDS.includes(c.id)).slice(0, 9)} />

      {CATEGORIES.map((cat, ci) => (
        <View key={cat.id} style={{ gap: spacing.sm }}>
          <SectionHeader title={cat.title} actionLabel="See all" onAction={() => router.push({ pathname: '/category/[id]', params: { id: cat.id } })} />
          <HorizontalList items={calculatorsInCategory(cat.id).slice(0, 8)} />
          {ci === 1 ? <NativeAdCard /> : null}
        </View>
      ))}

      <AdBanner placement="home-bottom" />

      <Card tone="soft" style={{ gap: spacing.sm }}>
        <AppText variant="subheading">Planning tools</AppText>
        <AppText color="secondary">Track goals, budgets, loans, and net worth over time.</AppText>
        <Button label="Open goal dashboard" icon="target" variant="secondary" onPress={() => router.push('/planning/goals')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 40, height: 40 },
  search: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  hero: { overflow: 'hidden' },
  heroCta: { flexDirection: 'row', alignItems: 'center' },
  heroIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
});
