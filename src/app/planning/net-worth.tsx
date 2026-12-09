import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { AdBanner } from '@/components/ads/AdBanner';
import { FinancialChart } from '@/components/charts/FinancialChart';
import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ListRow, SectionHeader } from '@/components/ui/Controls';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/States';
import { type NetWorthSnapshot, deleteNetWorthSnapshot, listNetWorthSnapshots } from '@/database/repositories/planning';
import { formatDate, formatMonthYear, formatValue } from '@/domain/formatting/format';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

export default function NetWorthTracker() {
  const { spacing } = useTheme();
  const revision = useAppStore((s) => s.dataRevision);
  const bumpData = useAppStore((s) => s.bumpData);
  const [snaps, setSnaps] = useState<NetWorthSnapshot[]>([]);
  const [deleting, setDeleting] = useState<NetWorthSnapshot | null>(null);

  useFocusEffect(
    useCallback(() => {
      listNetWorthSnapshots()
        .then(setSnaps)
        .catch(() => setSnaps([]));
    }, [revision]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const latest = snaps[snaps.length - 1];
  const first = snaps[0];
  const change = latest && first && snaps.length > 1 ? latest.netWorth - first.netWorth : null;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Net worth tracker' }} />
      {latest ? (
        <Card tone="soft" style={{ gap: spacing.xs, marginTop: spacing.lg }}>
          <AppText variant="caption" color="muted">
            Latest · {formatDate(latest.snapshotDate)}
          </AppText>
          <AppText variant="display">{formatValue(latest.netWorth, 'currencyWhole')}</AppText>
          {change !== null ? (
            <AppText color={change >= 0 ? 'success' : 'error'}>
              {formatValue(change, 'currencyWhole', { signed: true })} since {formatMonthYear(first!.snapshotDate)}
            </AppText>
          ) : null}
        </Card>
      ) : null}
      <Button label="Add snapshot" icon="plus" onPress={() => router.push({ pathname: '/calculator/[id]', params: { id: 'net-worth' } })} />
      {snaps.length >= 2 ? (
        <FinancialChart
          spec={{
            kind: 'line',
            title: 'Net worth over time',
            format: 'currencyWhole',
            xLabels: snaps.map((s) => formatMonthYear(s.snapshotDate)),
            series: [
              { name: 'Net worth', values: snaps.map((s) => s.netWorth) },
              { name: 'Assets', values: snaps.map((s) => s.totalAssets), dashed: true },
              { name: 'Liabilities', values: snaps.map((s) => s.totalLiabilities), dashed: true },
            ],
          }}
        />
      ) : null}
      <SectionHeader title="Snapshots" />
      {snaps.length === 0 ? (
        <EmptyState icon="scale" title="No snapshots yet" message="Use the Net Worth Calculator and tap Save snapshot to start tracking over time." />
      ) : (
        <Card padded={false}>
          {[...snaps].reverse().map((s) => (
            <ListRow
              key={s.id}
              icon="calendar"
              title={formatValue(s.netWorth, 'currencyWhole')}
              subtitle={`${formatDate(s.snapshotDate)} · assets ${formatValue(s.totalAssets, 'currencyWhole')} · liabilities ${formatValue(s.totalLiabilities, 'currencyWhole')}`}
              right={<IconButton icon="trash" size={18} label="Delete snapshot" onPress={() => setDeleting(s)} />}
            />
          ))}
        </Card>
      )}
      {snaps.length > 0 ? <AdBanner placement="net-worth" /> : null}
      <ConfirmDialog
        visible={!!deleting}
        title="Delete snapshot?"
        message="This snapshot will be removed from this device."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteNetWorthSnapshot(deleting.id);
          setDeleting(null);
          bumpData();
        }}
      />
    </Screen>
  );
}
