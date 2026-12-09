import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdBanner } from '@/components/ads/AdBanner';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useFormat } from '@/hooks/useFormat';
import { tableToCsv } from '@/services/exports/csv';
import { ExportError, exportCsv } from '@/services/exports/share';
import { useTableViewerStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

const ROW_HEIGHT = 36;

/** Virtualized full-table viewer for long schedules (e.g. 1,560 weekly payments). */
export default function TableScreen() {
  const { colors, spacing } = useTheme();
  const fmt = useFormat();
  const table = useTableViewerStore((s) => s.table);
  const title = useTableViewerStore((s) => s.calculatorTitle);
  const [busy, setBusy] = useState(false);
  if (!table) return <EmptyState icon="spreadsheet" title="No table to show" message="Open a calculator and choose View full table." />;
  const width = (key: string) => (key === 'period' || key === 'year' || key === 'month' ? 56 : key === 'date' ? 116 : 124);
  const total = table.columns.reduce((s, c) => s + width(c.key), 0);
  return (
    <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: table.title }} />
      <View style={{ padding: spacing.lg, gap: spacing.sm }}>
        <AppText variant="caption" color="muted">
          {title} · {table.rows.length.toLocaleString('en-US')} rows
        </AppText>
        <Button
          label="Export CSV"
          icon="spreadsheet"
          variant="secondary"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await exportCsv(tableToCsv(table), `${title}-${table.title}`);
            } catch (e) {
              toast(e instanceof ExportError ? e.message : 'Export failed.', 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
        <AdBanner placement="table" />
      </View>
      <ScrollView horizontal style={styles.flex}>
        <View style={{ width: total, flex: 1 }}>
          <View style={[styles.tr, { borderBottomColor: colors.borderStrong, backgroundColor: colors.surface }]}>
            {table.columns.map((c) => (
              <AppText key={c.key} variant="micro" color="muted" style={[styles.td, { width: width(c.key) }]} numberOfLines={2}>
                {c.label.toUpperCase()}
              </AppText>
            ))}
          </View>
          <FlatList
            data={table.rows}
            keyExtractor={(_, i) => String(i)}
            initialNumToRender={30}
            maxToRenderPerBatch={40}
            windowSize={11}
            getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
            renderItem={({ item, index }) => (
              <View style={[styles.tr, { height: ROW_HEIGHT, borderBottomColor: colors.border, backgroundColor: index % 2 ? colors.surfaceAlt : colors.background }]}>
                {table.columns.map((c) => (
                  <AppText key={c.key} variant="caption" style={[styles.td, { width: width(c.key), fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                    {typeof item[c.key] === 'number' || c.format === 'date' || c.format === 'monthYear' ? fmt(item[c.key] as number | string, c.format, { digits: c.digits }) : String(item[c.key] ?? '')}
                  </AppText>
                ))}
              </View>
            )}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: ROW_HEIGHT },
  td: { paddingHorizontal: 8 },
});
