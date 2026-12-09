import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { describeInputs, formatMetric } from '@/calculators/describe';
import { getCalculator } from '@/calculators/registry';
import type { CalcResult, Metric, Values } from '@/calculators/types';
import { validateValues } from '@/calculators/validation';
import { AdBanner } from '@/components/ads/AdBanner';
import { FinancialChart } from '@/components/charts/FinancialChart';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { type SavedCalculation, listSaved } from '@/database/repositories/savedCalculations';
import { mergeWithDefaults } from '@/features/calculator/useCalculation';
import { buildComparisonReport } from '@/services/exports/report';
import { ExportError, exportPdf } from '@/services/exports/share';
import { useDraftStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

interface Candidate {
  key: string;
  name: string;
  values: Values;
}

const MAX = 4;

export default function CompareRoute() {
  const { id, preselect } = useLocalSearchParams<{ id: string; preselect?: string }>();
  const def = getCalculator(String(id));
  const { colors, spacing, radius } = useTheme();
  const draft = useDraftStore((s) => (def ? s.drafts[def.id] : undefined));
  const [saved, setSaved] = useState<SavedCalculation[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!def) return;
    listSaved({ calculatorId: def.id, limit: 200 })
      .then((rows) => {
        setSaved(rows);
        const initial = [preselect, ...(draft ? ['__current'] : []), ...rows.map((r) => r.id)].filter((x): x is string => !!x);
        setSelected(Array.from(new Set(initial)).slice(0, 2));
      })
      .catch(() => setSaved([]));
  }, [def, preselect]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = useMemo<Candidate[]>(() => {
    if (!def || !saved) return [];
    const list: Candidate[] = saved.map((s) => ({ key: s.id, name: s.name, values: mergeWithDefaults(def, s.inputs) }));
    if (draft) list.unshift({ key: '__current', name: 'Current inputs (unsaved)', values: draft });
    return list;
  }, [def, saved, draft]);

  const columns = useMemo(() => {
    if (!def) return [];
    return selected
      .map((key) => candidates.find((c) => c.key === key))
      .filter((c): c is Candidate => !!c)
      .map((c) => {
        const v = validateValues(def, c.values);
        if (!v.ok) return { ...c, result: null as CalcResult | null, inputs: describeInputs(def, c.values) };
        try {
          return { ...c, result: def.compute(v.data), inputs: describeInputs(def, v.data) };
        } catch {
          return { ...c, result: null, inputs: describeInputs(def, c.values) };
        }
      });
  }, [def, selected, candidates]);

  if (!def) return <ErrorState title="Calculator not found" message="This calculator is not available." />;
  if (!saved) return <LoadingState />;

  const toggle = (key: string) =>
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : s.length >= MAX ? (toast(`Compare up to ${MAX} scenarios at a time.`, 'info'), s) : [...s, key]));

  const ok = columns.filter((c) => c.result) as (Candidate & { result: CalcResult; inputs: ReturnType<typeof describeInputs> })[];
  const metricLabels = Array.from(new Set(ok.flatMap((c) => [c.result.primary.label, ...c.result.metrics.map((m) => m.label)])));
  const find = (r: CalcResult, label: string): Metric | undefined => (r.primary.label === label ? r.primary : r.metrics.find((m) => m.label === label));
  const inputLabels = Array.from(new Set(ok.flatMap((c) => c.inputs.map((i) => i.label))));
  const numericPrimary = ok.length >= 2 && ok.every((c) => typeof c.result.primary.value === 'number');
  const colW = 150;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: `Compare · ${def.shortTitle}` }} />
      <AppText color="muted" style={{ paddingTop: spacing.lg }}>
        Choose 2–{MAX} scenarios. Save a scenario from the calculator to add it here.
      </AppText>

      {candidates.length < 2 ? (
        <EmptyState
          icon="scale"
          title="Save another scenario"
          message="You need at least two scenarios to compare. Save this calculation, change an input (like the interest rate), and save again."
          actionLabel="Back to calculator"
          onAction={() => router.back()}
        />
      ) : (
        <Card padded={false}>
          {candidates.map((c) => {
            const on = selected.includes(c.key);
            return (
              <Pressable
                key={c.key}
                onPress={() => toggle(c.key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={c.name}
                style={[styles.pick, { paddingHorizontal: spacing.lg, gap: spacing.md, borderBottomColor: colors.border }]}
              >
                <View style={[styles.check, { borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : 'transparent', borderRadius: radius.sm }]}>
                  {on ? <Icon name="check" size={14} color={colors.onPrimary} /> : null}
                </View>
                <AppText variant={on ? 'bodyStrong' : 'body'} style={styles.flex}>
                  {c.name}
                </AppText>
              </Pressable>
            );
          })}
        </Card>
      )}

      {ok.length >= 2 ? (
        <>
          <Card style={{ gap: spacing.md }}>
            <AppText variant="subheading" accessibilityRole="header">
              Results side by side
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                <View style={[styles.tr, { borderBottomColor: colors.borderStrong }]}>
                  <View style={{ width: 150 }} />
                  {ok.map((c) => (
                    <AppText key={c.key} variant="label" style={[styles.td, { width: colW }]} numberOfLines={2}>
                      {c.name}
                    </AppText>
                  ))}
                </View>
                {metricLabels.map((label) => (
                  <View key={label} style={[styles.tr, { borderBottomColor: colors.border }]}>
                    <AppText variant="caption" color="secondary" style={[styles.td, { width: 150 }]}>
                      {label}
                    </AppText>
                    {ok.map((c) => {
                      const m = find(c.result, label);
                      return (
                        <AppText key={c.key} variant="bodyStrong" style={[styles.td, { width: colW }]}>
                          {m ? (typeof m.value === 'string' && m.format === 'text' ? m.value : formatMetric(m)) : '—'}
                        </AppText>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          </Card>

          {numericPrimary ? (
            <FinancialChart
              spec={{ kind: 'bar', title: ok[0]!.result.primary.label, format: ok[0]!.result.primary.format, categories: ok.map((c) => c.name), series: [{ name: ok[0]!.result.primary.label, values: ok.map((c) => Number(c.result.primary.value)) }] }}
            />
          ) : null}

          <Card style={{ gap: spacing.md }}>
            <AppText variant="subheading" accessibilityRole="header">
              Inputs
            </AppText>
            <AppText variant="caption" color="muted">
              Differences are highlighted.
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                {inputLabels.map((label) => {
                  const vals = ok.map((c) => c.inputs.find((i) => i.label === label)?.value ?? '—');
                  const differs = new Set(vals).size > 1;
                  return (
                    <View key={label} style={[styles.tr, { borderBottomColor: colors.border, backgroundColor: differs ? colors.warningSoft : 'transparent' }]}>
                      <AppText variant="caption" color="secondary" style={[styles.td, { width: 150 }]}>
                        {label}
                      </AppText>
                      {vals.map((v, i) => (
                        <AppText key={i} variant={differs ? 'label' : 'caption'} style={[styles.td, { width: colW }]}>
                          {v}
                        </AppText>
                      ))}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </Card>

          <Button
            label="Export comparison PDF"
            icon="fileText"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await exportPdf(buildComparisonReport(def.title, ok.map((c) => ({ name: c.name, inputs: c.inputs, result: c.result }))), `${def.title}-comparison`);
              } catch (e) {
                toast(e instanceof ExportError ? e.message : 'Export failed.', 'error');
              } finally {
                setBusy(false);
              }
            }}
          />
          <AdBanner placement="compare" />
        </>
      ) : columns.length >= 2 ? (
        <Card tone="warning">
          <AppText color="secondary">One of the selected scenarios has inputs that can no longer be calculated. Open it to fix the inputs.</AppText>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pick: { minHeight: 52, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  check: { width: 22, height: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 40 },
  td: { paddingHorizontal: 6, paddingVertical: 6 },
});
