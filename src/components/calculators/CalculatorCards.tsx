import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { AnyCalculator, CategoryDefinition } from '@/calculators/types';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

export const openCalculator = (id: string, savedId?: string) => router.push({ pathname: '/calculator/[id]', params: savedId ? { id, savedId } : { id } });

/** Full-width row card used in category lists and search results. */
export const CalculatorRow = memo(function CalculatorRow({ calc }: { calc: AnyCalculator }) {
  const { colors, spacing, radius } = useTheme();
  const isFav = useAppStore((s) => s.favorites.includes(calc.id));
  return (
    <Card onPress={() => openCalculator(calc.id)} accessibilityLabel={`${calc.title}. ${calc.description}`} style={[styles.row, { gap: spacing.md }]}>
      <View style={[styles.iconBox, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
        <Icon name={calc.icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{calc.title}</AppText>
        <AppText variant="caption" color="muted" numberOfLines={2}>
          {calc.description}
        </AppText>
      </View>
      {isFav ? <Icon name="star" size={16} color={colors.warning} fill={colors.warning} /> : <Icon name="chevronRight" size={18} color={colors.textMuted} />}
    </Card>
  );
});

/** Compact tile used in horizontal shortcut grids. */
export const CalculatorTile = memo(function CalculatorTile({ calc, width }: { calc: AnyCalculator; width?: number }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <Pressable
      onPress={() => openCalculator(calc.id)}
      accessibilityRole="button"
      accessibilityLabel={calc.title}
      android_ripple={{ color: colors.border }}
      style={({ pressed }) => [
        styles.tile,
        { width, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderColor: colors.border, gap: spacing.sm },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
        <Icon name={calc.icon} size={20} color={colors.primary} />
      </View>
      <AppText variant="label" numberOfLines={2}>
        {calc.shortTitle}
      </AppText>
    </Pressable>
  );
});

export const CategoryCard = memo(function CategoryCard({ category, count }: { category: CategoryDefinition; count: number }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <Card onPress={() => router.push({ pathname: '/category/[id]', params: { id: category.id } })} accessibilityLabel={`${category.title}, ${count} calculators`} style={[styles.row, { gap: spacing.md }]}>
      <View style={[styles.iconBoxLarge, { backgroundColor: colors.primary, borderRadius: radius.md }]}>
        <Icon name={category.icon} size={24} color={colors.onPrimary} />
      </View>
      <View style={styles.flex}>
        <AppText variant="subheading">{category.title}</AppText>
        <AppText variant="caption" color="muted" numberOfLines={2}>
          {category.description}
        </AppText>
      </View>
      <View style={[styles.count, { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill }]}>
        <AppText variant="micro" color="secondary">
          {count}
        </AppText>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  iconBox: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  iconBoxLarge: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tile: { minHeight: 104, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'space-between' },
  count: { minWidth: 28, height: 24, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
});
