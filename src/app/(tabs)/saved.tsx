import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeInputs } from '@/calculators/describe';
import { getCalculator } from '@/calculators/registry';
import type { AnyCalculator } from '@/calculators/types';
import { validateValues } from '@/calculators/validation';
import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { CalculatorRow, openCalculator } from '@/components/calculators/CalculatorCards';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ListRow, Segmented } from '@/components/ui/Controls';
import { ConfirmDialog, Dialog, TextPromptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { GOAL_TYPE_LABEL, type FinancialGoal, listGoals } from '@/database/repositories/planning';
import { type SavedCalculation, deleteSaved, duplicateSaved, listSaved, setPinned, updateSaved } from '@/database/repositories/savedCalculations';
import { formatDate, formatValue, type ValueFormat } from '@/domain/formatting/format';
import { mergeWithDefaults } from '@/features/calculator/useCalculation';
import { buildCalculatorReport } from '@/services/exports/report';
import { ExportError, exportPdf } from '@/services/exports/share';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'saved' | 'favorites' | 'history' | 'goals';
const PAGE = 50;

function SavedItem({ item, onMenu }: { item: SavedCalculation; onMenu: () => void }) {
  const { colors, spacing, radius } = useTheme();
  const calc = getCalculator(item.calculatorId);
  const p = item.resultSnapshot.primary;
  return (
    // The open-area and the More button are siblings: a button nested inside a pressable card is invalid HTML on web.
    <Card padded={false} style={[styles.row, { paddingRight: spacing.md }]}>
      <Pressable
        onPress={() => openCalculator(item.calculatorId, item.id)}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${calc?.title ?? ''}`}
        accessibilityHint="Opens this saved calculation"
        android_ripple={{ color: colors.border, borderless: false }}
        style={({ pressed }) => [styles.row, styles.flex, { gap: spacing.md, padding: spacing.lg }, pressed && styles.pressed]}
      >
        <View style={[styles.iconBox, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
          <Icon name={calc?.icon ?? 'calculator'} size={20} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <View style={[styles.row, { gap: 6 }]}>
            {item.isPinned ? <Icon name="star" size={14} color={colors.warning} fill={colors.warning} /> : null}
            <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
              {item.name}
            </AppText>
          </View>
          <AppText variant="caption" color="muted" numberOfLines={1}>
            {calc?.shortTitle ?? 'Unavailable calculator'} · {formatDate(item.updatedAt.slice(0, 10))}
          </AppText>
          {p ? (
            <AppText variant="caption" color="secondary" numberOfLines={1}>
              {p.label}: {typeof p.value === 'number' ? formatValue(p.value, p.format as ValueFormat) : p.value}
            </AppText>
          ) : null}
        </View>
      </Pressable>
      <Button label="More" compact variant="ghost" onPress={onMenu} />
    </Card>
  );
}

export default function SavedTab() {
  const { colors, spacing, radius, typography } = useTheme();
  const revision = useAppStore((s) => s.dataRevision);
  const bumpData = useAppStore((s) => s.bumpData);
  const favorites = useAppStore((s) => s.favorites);
  const recents = useAppStore((s) => s.recents);
  const [tab, setTab] = useState<Tab>('saved');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SavedCalculation[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [menu, setMenu] = useState<SavedCalculation | null>(null);
  const [renaming, setRenaming] = useState<SavedCalculation | null>(null);
  const [deleting, setDeleting] = useState<SavedCalculation | null>(null);

  const load = useCallback(
    async (offset = 0) => {
      try {
        const page = await listSaved({ search: query, limit: PAGE, offset });
        setItems((prev) => (offset === 0 ? page : [...prev, ...page]));
        setHasMore(page.length === PAGE);
      } catch {
        setItems([]);
      }
    },
    [query],
  );

  useFocusEffect(
    useCallback(() => {
      void load(0);
      listGoals()
        .then(setGoals)
        .catch(() => setGoals([]));
    }, [load, revision]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const exportItem = async (s: SavedCalculation) => {
    const def = getCalculator(s.calculatorId);
    if (!def) return;
    const v = validateValues(def, mergeWithDefaults(def, s.inputs));
    if (!v.ok) {
      toast('Open this calculation to fix its inputs before exporting.', 'error');
      return;
    }
    try {
      const result = def.compute(v.data);
      await exportPdf(
        buildCalculatorReport({
          title: def.title,
          scenarioName: s.name,
          inputs: describeInputs(def, v.data),
          result,
          assumptions: def.assumptions,
        }),
        `${s.name}-report`,
      );
    } catch (e) {
      toast(e instanceof ExportError ? e.message : 'The report could not be created.', 'error');
    }
  };

  const pick = (ids: string[]) => ids.map(getCalculator).filter((c): c is AnyCalculator => !!c);

  const header = (
    <View style={{ gap: spacing.md, paddingTop: spacing.md }}>
      <AppText variant="title" accessibilityRole="header">
        Saved
      </AppText>
      <Segmented
        label="Saved section"
        value={tab}
        onChange={(v) => setTab(v as Tab)}
        options={[
          { value: 'saved', label: 'Scenarios' },
          { value: 'favorites', label: 'Favorites' },
          { value: 'history', label: 'History' },
          { value: 'goals', label: 'Goals' },
        ]}
      />
      {tab === 'saved' ? (
        <View
          style={[
            styles.search,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.pill,
              paddingHorizontal: spacing.lg,
            },
          ]}
        >
          <Icon name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search saved scenarios"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search saved scenarios"
            returnKeyType="search"
            style={[typography.body, styles.flex, { color: colors.text, marginLeft: spacing.sm }]}
          />
        </View>
      ) : null}
    </View>
  );

  const content = useMemo(() => {
    if (tab === 'favorites') {
      const favs = pick(favorites);
      return favs.length ? (
        favs.map((c) => <CalculatorRow key={c.id} calc={c} />)
      ) : (
        <EmptyState icon="star" title="No favorites yet" message="Tap the star on any calculator to keep it here." actionLabel="Browse calculators" onAction={() => router.navigate('/finance')} />
      );
    }
    if (tab === 'history') {
      const hist = pick(recents);
      return hist.length ? (
        <>
          <AppText variant="caption" color="muted">
            Only the calculators you opened are recorded — never the numbers you entered.
          </AppText>
          {hist.map((c) => (
            <CalculatorRow key={c.id} calc={c} />
          ))}
        </>
      ) : (
        <EmptyState icon="clock" title="No history yet" message="Calculators you open will appear here." />
      );
    }
    if (tab === 'goals') {
      return (
        <>
          {goals.length === 0 ? (
            <EmptyState
              icon="target"
              title="No goals yet"
              message="Create savings, debt payoff, or emergency fund goals and track progress."
              actionLabel="Open goal dashboard"
              onAction={() => router.push('/planning/goals')}
            />
          ) : (
            <>
              {goals.map((g) => (
                <Card key={g.id} onPress={() => router.push('/planning/goals')} style={{ gap: spacing.xs }}>
                  <AppText variant="bodyStrong">{g.name}</AppText>
                  <AppText variant="caption" color="muted">
                    {GOAL_TYPE_LABEL[g.goalType]} · {formatValue(g.currentAmount, 'currencyWhole')} of {formatValue(g.targetAmount, 'currencyWhole')}
                  </AppText>
                </Card>
              ))}
              <Button label="Open goal dashboard" variant="secondary" icon="target" onPress={() => router.push('/planning/goals')} />
            </>
          )}
        </>
      );
    }
    return null;
  }, [tab, favorites, recents, goals]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: colors.background }]}>
      {tab === 'saved' ? (
        <FlatList
          data={items}
          keyExtractor={(s) => s.id}
          ListHeaderComponent={header}
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingTop: 0,
          }}
          renderItem={({ item, index }) =>
            index === 2 ? (
              <View style={{ gap: spacing.md }}>
                <SavedItem item={item} onMenu={() => setMenu(item)} />
                <NativeAdCard />
              </View>
            ) : (
              <SavedItem item={item} onMenu={() => setMenu(item)} />
            )
          }
          onEndReached={() => hasMore && void load(items.length)}
          onEndReachedThreshold={0.4}
          initialNumToRender={12}
          windowSize={7}
          removeClippedSubviews
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <EmptyState
              icon="bookmark"
              title={query ? 'No matches' : 'No saved calculations yet'}
              message={query ? 'Try a different name.' : 'Save a mortgage or finance scenario to find it here.'}
              actionLabel={query ? undefined : 'Calculate a mortgage'}
              onAction={query ? undefined : () => openCalculator('mortgage')}
            />
          }
          ListFooterComponent={items.length > 0 ? <AdBanner placement="saved" /> : undefined}
        />
      ) : (
        <FlatList
          data={[0]}
          keyExtractor={() => tab}
          ListHeaderComponent={header}
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.md,
            paddingTop: 0,
          }}
          renderItem={() => <View style={{ gap: spacing.md }}>{content}</View>}
        />
      )}

      <Dialog visible={!!menu} onClose={() => setMenu(null)} title={menu?.name ?? ''} actions={<Button label="Close" variant="ghost" compact onPress={() => setMenu(null)} />}>
        {menu ? (
          <View style={{ marginHorizontal: -16 }}>
            <ListRow
              icon="pencil"
              title="Open & edit"
              onPress={() => {
                setMenu(null);
                openCalculator(menu.calculatorId, menu.id);
              }}
            />
            <ListRow
              icon="fileText"
              title="Rename"
              onPress={() => {
                setRenaming(menu);
                setMenu(null);
              }}
            />
            <ListRow
              icon="copy"
              title="Duplicate"
              onPress={async () => {
                setMenu(null);
                await duplicateSaved(menu.id);
                bumpData();
                toast('Duplicated');
              }}
            />
            <ListRow
              icon="star"
              title={menu.isPinned ? 'Unpin from top' : 'Pin to top'}
              onPress={async () => {
                setMenu(null);
                await setPinned(menu.id, !menu.isPinned);
                bumpData();
              }}
            />
            <ListRow
              icon="scale"
              title="Compare with others"
              onPress={() => {
                setMenu(null);
                router.push({
                  pathname: '/compare/[id]',
                  params: { id: menu.calculatorId, preselect: menu.id },
                });
              }}
            />
            <ListRow
              icon="share"
              title="Export PDF"
              onPress={() => {
                const m = menu;
                setMenu(null);
                void exportItem(m);
              }}
            />
            <ListRow
              icon="trash"
              title="Delete"
              destructive
              onPress={() => {
                setDeleting(menu);
                setMenu(null);
              }}
            />
          </View>
        ) : null}
      </Dialog>
      <TextPromptDialog
        visible={!!renaming}
        title="Rename"
        label="Name"
        initialValue={renaming?.name ?? ''}
        confirmLabel="Save"
        onCancel={() => setRenaming(null)}
        onSubmit={async (name) => {
          if (renaming) await updateSaved(renaming.id, { name });
          setRenaming(null);
          bumpData();
        }}
      />
      <ConfirmDialog
        visible={!!deleting}
        title="Delete saved calculation?"
        message={`“${deleting?.name ?? ''}” will be permanently removed from this device.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteSaved(deleting.id);
          setDeleting(null);
          bumpData();
          toast('Deleted');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  pressed: { opacity: 0.85 },
  iconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
