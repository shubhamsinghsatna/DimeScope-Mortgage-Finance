import { router } from 'expo-router';
import { memo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatMetric } from '@/calculators/describe';
import type { CalcResult, Metric, ResultSection, TableSpec, Tone } from '@/calculators/types';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Divider } from '@/components/ui/Controls';
import { Icon } from '@/components/ui/Icon';
import { getGlossaryTerm } from '@/features/glossary/glossary';
import { useFormat } from '@/hooks/useFormat';
import { useTableViewerStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

const useToneColor = () => {
  const { colors } = useTheme();
  return (tone?: Tone) =>
    tone === 'positive' ? colors.success : tone === 'negative' ? colors.error : tone === 'warning' ? colors.warning : tone === 'primary' ? colors.primary : colors.text;
};

const useMetricText = () => {
  const fmt = useFormat();
  return (m: Metric) => (typeof m.value === 'string' && m.format !== 'date' && m.format !== 'monthYear' ? m.value : fmt(m.value, m.format, { digits: m.digits, signed: m.signed }));
};

export const ResultHero = memo(function ResultHero({ primary }: { primary: CalcResult['primary'] }) {
  const { colors, spacing, radius } = useTheme();
  const text = useMetricText();
  const value = text(primary);
  return (
    <View
      style={[styles.hero, { backgroundColor: colors.heroGradientStart, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.xs }]}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${primary.label}: ${value}. ${primary.caption ?? ''}`}
    >
      <AppText variant="label" style={{ color: colors.onPrimary, opacity: 0.85 }}>
        {primary.label}
      </AppText>
      <AppText variant="display" style={{ color: colors.onPrimary }} adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {value}
      </AppText>
      {primary.caption ? (
        <AppText variant="caption" style={{ color: colors.onPrimary, opacity: 0.9 }}>
          {primary.caption}
        </AppText>
      ) : null}
    </View>
  );
});

export const MetricGrid = memo(function MetricGrid({ metrics }: { metrics: Metric[] }) {
  const { colors, spacing, radius } = useTheme();
  const toneColor = useToneColor();
  const text = useMetricText();
  if (metrics.length === 0) return null;
  return (
    <View style={[styles.grid, { gap: spacing.sm }]}>
      {metrics.map((m) => (
        <View
          key={m.label}
          style={[styles.metric, { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderColor: colors.border }]}
          accessible
          accessibilityLabel={`${m.label}: ${text(m)}${m.hint ? `, ${m.hint}` : ''}`}
        >
          <AppText variant="caption" color="muted" numberOfLines={2}>
            {m.label}
          </AppText>
          <AppText variant="subheading" style={{ color: toneColor(m.tone) }} numberOfLines={1} adjustsFontSizeToFit>
            {text(m)}
          </AppText>
          {m.hint ? (
            <AppText variant="micro" color="muted" numberOfLines={1}>
              {m.hint}
            </AppText>
          ) : null}
        </View>
      ))}
    </View>
  );
});

export const BreakdownCard = memo(function BreakdownCard({ section }: { section: ResultSection }) {
  const { spacing } = useTheme();
  const toneColor = useToneColor();
  const text = useMetricText();
  return (
    <Card style={{ gap: spacing.sm }}>
      <AppText variant="subheading" accessibilityRole="header">
        {section.title}
      </AppText>
      {section.rows.map((r, i) => (
        <View key={`${r.label}-${i}`} style={styles.breakRow} accessible accessibilityLabel={`${r.label}: ${text(r)}`}>
          <View style={styles.flex}>
            <AppText color="secondary">{r.label}</AppText>
            {r.hint ? (
              <AppText variant="caption" color="muted">
                {r.hint}
              </AppText>
            ) : null}
          </View>
          <AppText variant="bodyStrong" style={{ color: toneColor(r.tone) }}>
            {text(r)}
          </AppText>
        </View>
      ))}
      {section.total ? (
        <>
          <Divider />
          <View style={styles.breakRow} accessible accessibilityLabel={`${section.total.label}: ${text(section.total)}`}>
            <AppText variant="bodyStrong" style={styles.flex}>
              {section.total.label}
            </AppText>
            <AppText variant="subheading" style={{ color: toneColor(section.total.tone) }}>
              {text(section.total)}
            </AppText>
          </View>
        </>
      ) : null}
      {section.note ? (
        <AppText variant="caption" color="muted">
          {section.note}
        </AppText>
      ) : null}
    </Card>
  );
});

export function MessageList({ items, kind }: { items: string[]; kind: 'insight' | 'warning' }) {
  const { colors, spacing } = useTheme();
  if (items.length === 0) return null;
  const isWarning = kind === 'warning';
  return (
    <Card tone={isWarning ? 'warning' : 'info'} style={{ gap: spacing.sm }}>
      <View style={[styles.breakRow, { gap: spacing.sm }]}>
        <Icon name={isWarning ? 'warning' : 'sparkles'} size={18} color={isWarning ? colors.warning : colors.info} />
        <AppText variant="subheading" accessibilityRole="header" style={styles.flex}>
          {isWarning ? 'Keep in mind' : 'What this means'}
        </AppText>
      </View>
      {items.map((t) => (
        <AppText key={t} color="secondary">
          {'• '}
          {t}
        </AppText>
      ))}
    </Card>
  );
}

export function AssumptionsCard({ assumptions, formula, disclaimer, glossary }: { assumptions: string[]; formula?: string; disclaimer?: string; glossary?: string[] }) {
  const { spacing } = useTheme();
  const terms = (glossary ?? []).map(getGlossaryTerm).filter((t): t is NonNullable<typeof t> => !!t);
  return (
    <Card style={{ gap: spacing.md }}>
      {formula ? (
        <View style={{ gap: spacing.xs }}>
          <AppText variant="subheading" accessibilityRole="header">
            How it’s calculated
          </AppText>
          <AppText color="secondary">{formula}</AppText>
        </View>
      ) : null}
      <View style={{ gap: spacing.xs }}>
        <AppText variant="subheading" accessibilityRole="header">
          Assumptions & limitations
        </AppText>
        {assumptions.map((a) => (
          <AppText key={a} variant="caption" color="secondary">
            {'• '}
            {a}
          </AppText>
        ))}
        {disclaimer ? (
          <AppText variant="caption" color="secondary">
            {disclaimer}
          </AppText>
        ) : null}
      </View>
      {terms.length ? (
        <View style={{ gap: spacing.xs }}>
          <AppText variant="subheading" accessibilityRole="header">
            Key terms
          </AppText>
          {terms.map((t) => (
            <View key={t.id}>
              <AppText variant="label">{t.term}</AppText>
              <AppText variant="caption" color="secondary">
                {t.definition}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

/** Inline table preview; the full table opens in a virtualized screen. */
export const TablePreview = memo(function TablePreview({ table, calculatorTitle }: { table: TableSpec; calculatorTitle: string }) {
  const { colors, spacing } = useTheme();
  const fmt = useFormat();
  const open = useTableViewerStore((s) => s.open);
  const preview = table.rows.slice(0, table.previewRows ?? 12);
  const colWidth = (key: string) => (key === 'period' || key === 'year' || key === 'month' ? 52 : key === 'date' ? 110 : 120);
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.breakRow}>
        <AppText variant="subheading" accessibilityRole="header" style={styles.flex}>
          {table.title}
        </AppText>
        <AppText variant="caption" color="muted">
          {table.rows.length.toLocaleString('en-US')} rows
        </AppText>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
        <View>
          <View style={[styles.tr, { borderBottomColor: colors.borderStrong }]}>
            {table.columns.map((c) => (
              <AppText key={c.key} variant="micro" color="muted" style={[styles.td, { width: colWidth(c.key) }]} numberOfLines={2}>
                {c.label.toUpperCase()}
              </AppText>
            ))}
          </View>
          {preview.map((row, i) => (
            <View key={i} style={[styles.tr, { borderBottomColor: colors.border, backgroundColor: i % 2 ? colors.surfaceAlt : 'transparent' }]}>
              {table.columns.map((c) => (
                <AppText key={c.key} variant="caption" style={[styles.td, { width: colWidth(c.key), fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                  {typeof row[c.key] === 'number' || c.format === 'date' || c.format === 'monthYear' ? fmt(row[c.key] as number | string, c.format, { digits: c.digits }) : String(row[c.key] ?? '')}
                </AppText>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {table.rows.length > preview.length ? (
        <Button
          label="View full table"
          icon="spreadsheet"
          variant="secondary"
          onPress={() => {
            open(table, calculatorTitle);
            router.push('/table');
          }}
        />
      ) : null}
    </Card>
  );
});

export { formatMetric };

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  metric: { flexGrow: 1, flexBasis: '46%', minHeight: 76, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  breakRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 34, alignItems: 'center' },
  td: { paddingHorizontal: 6 },
});
