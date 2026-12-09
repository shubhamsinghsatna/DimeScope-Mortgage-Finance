import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeInputs, snapshotOf } from '@/calculators/describe';
import { getCalculator } from '@/calculators/registry';
import type { AnyCalculator, CalcResult, FieldSection, Values } from '@/calculators/types';
import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { FinancialChart } from '@/components/charts/FinancialChart';
import { AssumptionsCard, BreakdownCard, MessageList, MetricGrid, ResultHero, TablePreview } from '@/components/calculators/ResultBlocks';
import { type FieldErrors, FieldRenderer } from '@/components/forms/FieldRenderer';
import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog, TextPromptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { ErrorState, LoadingState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { netWorthLines } from '@/calculators/definitions/budget';
import { addNetWorthSnapshot, upsertGoal } from '@/database/repositories/planning';
import { type SavedCalculation, createSaved, getSaved, updateSaved } from '@/database/repositories/savedCalculations';
import { formatValue } from '@/domain/formatting/format';
import { todayISO } from '@/domain/math/dates';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { track } from '@/services/analytics/analytics';
import { showInterstitialAfterSave } from '@/services/ads/fullScreenAds';
import { recordCompletedCalculation } from '@/services/review/storeReview';
import { scheduleSubscriptionReminders } from '@/services/notifications/reminders';
import { useAppStore, useDraftStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

import { ExportMenu, type ExportPayload } from './ExportMenu';
import { calculatorResolver, mergeWithDefaults, useCalculation } from './useCalculation';

const DISCLAIMER = 'Calculations are estimates for informational purposes only and are not financial, investment, tax, or legal advice. Actual loan terms, taxes, investment results, and other costs may differ.';

function Section({ section, control, errors, values }: { section: FieldSection; control: ReturnType<typeof useForm<Values>>['control']; errors: FieldErrors; values: Values }) {
  const { spacing, colors } = useTheme();
  const [open, setOpen] = useState(!section.collapsed);
  const fields = section.fields.filter((f) => !f.visibleIf || f.visibleIf(values));
  if (fields.length === 0) return null;
  return (
    <Card style={{ gap: spacing.lg }}>
      {section.title ? (
        <Pressable
          onPress={section.collapsed ? () => setOpen((o) => !o) : undefined}
          disabled={!section.collapsed}
          accessibilityRole={section.collapsed ? 'button' : 'header'}
          accessibilityState={section.collapsed ? { expanded: open } : undefined}
          style={styles.sectionHead}
        >
          <View style={styles.flex}>
            <AppText variant="subheading">{section.title}</AppText>
            {section.description && open ? (
              <AppText variant="caption" color="muted">
                {section.description}
              </AppText>
            ) : null}
          </View>
          {section.collapsed ? <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={colors.textMuted} /> : null}
        </Pressable>
      ) : null}
      {open
        ? fields.map((field) => (
            <Controller
              key={field.key}
              control={control}
              name={field.key}
              render={({ field: { value, onChange } }) => <FieldRenderer field={field} value={value} onChange={onChange} errors={errors} path={field.key} values={values} />}
            />
          ))
        : null}
    </Card>
  );
}

function Results({ def, result, onSave, onCompare, onExport, onAction, saving, stale }: { def: AnyCalculator; result: CalcResult; onSave: () => void; onCompare: () => void; onExport: () => void; onAction: (a: string) => void; saving: boolean; stale: boolean }) {
  const { spacing } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(220)}>
      <View style={{ gap: spacing.lg, opacity: stale ? 0.45 : 1 }}>
      <ResultHero primary={result.primary} />
      <View style={[styles.actions, { gap: spacing.sm }]}>
        <Button label="Save" icon="bookmark" onPress={onSave} loading={saving} compact style={styles.flex} />
        {def.comparable !== false ? <Button label="Compare" icon="scale" variant="secondary" onPress={onCompare} compact style={styles.flex} /> : null}
        <Button label="Export" icon="share" variant="secondary" onPress={onExport} compact style={styles.flex} />
      </View>
      {def.actions?.length ? (
        <View style={[styles.actions, { gap: spacing.sm }]}>
          {def.actions.includes('trackGoal') ? <Button label="Track as goal" icon="target" variant="ghost" compact onPress={() => onAction('trackGoal')} /> : null}
          {def.actions.includes('netWorthSnapshot') ? <Button label="Save snapshot" icon="calendar" variant="ghost" compact onPress={() => onAction('netWorthSnapshot')} /> : null}
          {def.actions.includes('subscriptionReminders') ? <Button label="Renewal reminders" icon="bell" variant="ghost" compact onPress={() => onAction('subscriptionReminders')} /> : null}
        </View>
      ) : null}
      <MetricGrid metrics={result.metrics} />
      <MessageList items={result.insights} kind="insight" />
      <MessageList items={result.warnings} kind="warning" />
      {result.sections.map((s) => (
        <BreakdownCard key={s.title} section={s} />
      ))}
      {result.charts.map((c, i) => (
        <FinancialChart key={`${c.title}-${i}`} spec={c} />
      ))}
      {result.tables.map((t) => (
        <TablePreview key={t.id} table={t} calculatorTitle={def.title} />
      ))}
      </View>
    </Animated.View>
  );
}

export function CalculatorScreen({ id, savedId }: { id: string; savedId?: string }) {
  const def = getCalculator(id);
  const { colors, spacing, radius } = useTheme();
  const draft = useDraftStore((s) => (def ? s.drafts[def.id] : undefined));
  const setDraft = useDraftStore((s) => s.setDraft);
  const clearDraft = useDraftStore((s) => s.clearDraft);
  const favorites = useAppStore((s) => s.favorites);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const trackUsage = useAppStore((s) => s.trackUsage);
  const bumpData = useAppStore((s) => s.bumpData);

  const [saved, setSaved] = useState<SavedCalculation | null>(null);
  const [loading, setLoading] = useState(!!savedId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExample, setIsExample] = useState(!savedId && !draft);
  const [dialog, setDialog] = useState<'save' | 'saveAs' | 'export' | 'reset' | null>(null);
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const resultsY = useRef(0);
  // Store review: this visit counts as a completed calculation once the user has changed an
  // input and seen a valid result (or saved). It's recorded when they leave the calculator.
  const editedRef = useRef(false);
  const completedRef = useRef(false);

  const initial = useMemo<Values>(() => (def ? (draft && !savedId ? draft : def.defaults()) : {}), [def, savedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const resolver = useMemo(() => (def ? calculatorResolver(def) : undefined), [def]);
  const form = useForm<Values>({ defaultValues: initial, resolver, mode: 'onChange' });
  const values = useWatch({ control: form.control }) as Values;
  const debounced = useDebouncedValue(values, 250);
  const calc = useCalculation(def, debounced);

  useEffect(() => {
    if (def) void trackUsage(def.id);
  }, [def, trackUsage]);

  // Load a saved scenario.
  useEffect(() => {
    if (!def || !savedId) return;
    let alive = true;
    (async () => {
      try {
        const s = await getSaved(savedId);
        if (!alive) return;
        if (!s || s.calculatorId !== def.id) {
          setLoadError('This saved calculation could not be found. It may have been deleted.');
        } else {
          setSaved(s);
          form.reset(mergeWithDefaults(def, s.inputs));
          if (s.schemaVersion !== def.version) toast('Saved with an earlier version — please review the inputs.', 'info');
        }
      } catch {
        if (alive) setLoadError('Saved data is unavailable right now.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [def, savedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep an in-memory draft so leaving and returning preserves inputs.
  useEffect(() => {
    if (def && !savedId && !loading) setDraft(def.id, debounced);
  }, [def, debounced, savedId, loading, setDraft]);

  // Example badge clears on the first edit.
  useEffect(() => {
    // react-hook-form's watch() subscription is not React-Compiler-compatible; this component
    // is simply left uncompiled, which is fine — it is already memoized where it matters.
    // eslint-disable-next-line react-hooks/incompatible-library
    const sub = form.watch((_v, info) => {
      if (info.name) {
        setIsExample(false);
        editedRef.current = true;
      }
    });
    return () => sub.unsubscribe();
  }, [form]);

  useEffect(() => {
    if (editedRef.current && calc?.kind === 'ok') completedRef.current = true;
  }, [calc]);

  useEffect(
    () => () => {
      if (completedRef.current) void recordCompletedCalculation();
    },
    [],
  );

  const errors = useMemo<FieldErrors>(() => {
    const out: FieldErrors = {};
    for (const [k, v] of Object.entries(form.formState.errors)) if (v && typeof v === 'object' && 'message' in v && typeof v.message === 'string') out[k] = v.message;
    if (calc?.kind === 'error' && calc.field && !out[calc.field]) out[calc.field] = calc.message;
    return out;
  }, [form.formState.errors, calc]);

  const result = calc?.kind === 'ok' ? calc.result : calc?.lastResult ?? null;
  const validData = calc?.kind === 'ok' ? calc.data : null;

  const payload = useMemo<ExportPayload | null>(
    () => (def && result && validData ? { title: def.title, scenarioName: saved?.name, inputs: describeInputs(def, validData), result, assumptions: def.assumptions } : null),
    [def, result, validData, saved?.name],
  );

  const persist = useCallback(
    async (name: string, asNew: boolean) => {
      if (!def || calc?.kind !== 'ok') return;
      setSaving(true);
      try {
        const data = { name, schemaVersion: def.version, inputs: calc.data, assumptions: def.assumptions, resultSnapshot: snapshotOf(calc.result) };
        if (saved && !asNew) {
          const u = await updateSaved(saved.id, data);
          if (u) setSaved(u);
        } else {
          const c = await createSaved({ calculatorId: def.id, ...data });
          setSaved(c);
          clearDraft(def.id);
        }
        bumpData();
        toast(`Saved “${name}”`);
        track({ name: 'calculation_saved', params: { calculator_id: def.id } });
        completedRef.current = true;
        showInterstitialAfterSave('save-calculation');
      } catch {
        toast('Could not save. Please try again.', 'error');
      } finally {
        setSaving(false);
        setDialog(null);
      }
    },
    [def, calc, saved, bumpData, clearDraft],
  );

  const runAction = useCallback(
    async (action: string) => {
      if (!def || calc?.kind !== 'ok') return;
      const v = calc.data;
      try {
        if (action === 'netWorthSnapshot') {
          const { assets, liabilities } = netWorthLines(v);
          await addNetWorthSnapshot(todayISO(), assets.filter((a) => a.amount > 0), liabilities.filter((l) => l.amount > 0));
          bumpData();
          toast('Net worth snapshot saved');
        } else if (action === 'trackGoal') {
          const isEmergency = def.id === 'emergency-fund';
          await upsertGoal({
            name: isEmergency ? 'Emergency fund' : String(v.goalName ?? 'Savings goal'),
            goalType: isEmergency ? 'emergency' : 'savings',
            targetAmount: isEmergency ? Number(v.monthlyExpenses) * Number(v.coverageMonths) : Number(v.targetAmount),
            currentAmount: Number(isEmergency ? v.currentSavings : v.currentSavings) || 0,
            targetDate: isEmergency ? null : String(v.targetDate),
            monthlyContribution: Number(isEmergency ? v.monthlySavings : v.monthlyContribution) || 0,
          });
          bumpData();
          toast('Goal added to your dashboard');
        } else if (action === 'subscriptionReminders') {
          const items = (v.items as { name: string; renewalDate: string }[]) ?? [];
          const r = await scheduleSubscriptionReminders(items);
          toast(r.reason ?? `${r.scheduled} renewal reminder${r.scheduled === 1 ? '' : 's'} scheduled`, r.reason ? 'error' : 'success');
        }
      } catch {
        toast('That action could not be completed.', 'error');
      }
    },
    [def, calc, bumpData],
  );

  if (!def) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: 'Not found' }} />
        <ErrorState title="Calculator not found" message="This calculator is not available in this version of DimeScope." onRetry={() => router.back()} />
      </SafeAreaView>
    );
  }

  const isFav = favorites.includes(def.id);
  const primaryText = result ? formatValue(result.primary.value, result.primary.format) : '—';

  return (
    <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: def.shortTitle,
          headerRight: () => (
            <View style={styles.headerActions}>
              <IconButton icon="star" label={isFav ? 'Remove from favorites' : 'Add to favorites'} color={isFav ? colors.warning : colors.text} filled={isFav} onPress={() => void toggleFavorite(def.id)} />
              <IconButton icon="reset" label="Reset to example values" onPress={() => setDialog('reset')} />
            </View>
          ),
        }}
      />
      {loading ? (
        <LoadingState label="Opening saved calculation…" />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={() => router.back()} />
      ) : (
        <>
          <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={styles.flex} contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl }}>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="title" accessibilityRole="header">
                {saved ? saved.name : def.title}
              </AppText>
              <AppText color="secondary">{saved ? def.title : def.description}</AppText>
              {isExample ? (
                <View style={[styles.badge, { backgroundColor: colors.infoSoft, borderRadius: radius.pill }]}>
                  <Icon name="info" size={14} color={colors.info} />
                  <AppText variant="caption" color="info">
                    Example values — replace them with your own
                  </AppText>
                </View>
              ) : null}
            </View>

            {def.sections.map((section, i) => (
              <Section key={section.title ?? i} section={section} control={form.control} errors={errors} values={values} />
            ))}

            <View onLayout={(e) => (resultsY.current = e.nativeEvent.layout.y)} style={{ gap: spacing.lg }}>
              <AppText variant="heading" accessibilityRole="header">
                Results
              </AppText>
              {calc?.kind === 'invalid' ? (
                <Card tone="warning">
                  <AppText color="secondary">Fix the highlighted {calc.issues.length === 1 ? 'field' : 'fields'} to update results.</AppText>
                </Card>
              ) : null}
              {calc?.kind === 'error' ? (
                <Card tone="error">
                  <AppText color="secondary" accessibilityRole="alert">
                    {calc.message}
                  </AppText>
                </Card>
              ) : null}
              {result ? (
                <Results
                  def={def}
                  result={result}
                  stale={calc?.kind !== 'ok'}
                  saving={saving}
                  onSave={() => (calc?.kind === 'ok' ? setDialog(saved ? 'save' : 'saveAs') : toast('Fix the highlighted fields first.', 'error'))}
                  onCompare={() => router.push({ pathname: '/compare/[id]', params: { id: def.id } })}
                  onExport={() => (payload ? setDialog('export') : toast('Fix the highlighted fields first.', 'error'))}
                  onAction={(a) => void runAction(a)}
                />
              ) : null}
              <AdBanner placement="calculator-results" />
              <AssumptionsCard assumptions={def.assumptions} formula={def.formula} disclaimer={def.disclaimer} glossary={def.glossary} />
              <NativeAdCard />
              <AppText variant="caption" color="muted">
                {DISCLAIMER}
              </AppText>
            </View>
          </ScrollView>

          {result ? (
            <View style={[styles.stickyBar, { backgroundColor: colors.surfaceRaised, borderTopColor: colors.border, paddingHorizontal: spacing.lg, gap: spacing.md }]}>
              <View style={styles.flex}>
                <AppText variant="caption" color="muted" numberOfLines={1}>
                  {result.primary.label}
                </AppText>
                <AppText variant="heading" numberOfLines={1} adjustsFontSizeToFit>
                  {typeof result.primary.value === 'string' && result.primary.format === 'text' ? result.primary.value : primaryText}
                </AppText>
              </View>
              <Button label="Results" icon="chevronDown" compact variant="secondary" onPress={() => scrollRef.current?.scrollTo({ y: resultsY.current, animated: true })} />
            </View>
          ) : null}
        </>
      )}

      <TextPromptDialog
        visible={dialog === 'save' || dialog === 'saveAs'}
        title={dialog === 'save' ? 'Save changes' : 'Save calculation'}
        label="Name"
        initialValue={saved?.name ?? `My ${def.shortTitle.toLowerCase()} scenario`}
        confirmLabel={dialog === 'save' ? 'Update' : 'Save'}
        secondaryLabel={dialog === 'save' ? 'Save as new' : undefined}
        onSecondary={(name) => void persist(name === saved?.name ? `${name} (copy)` : name, true)}
        onCancel={() => setDialog(null)}
        onSubmit={(name) => void persist(name, dialog === 'saveAs')}
      />
      <ExportMenu visible={dialog === 'export'} onClose={() => setDialog(null)} payload={payload} />
      <ConfirmDialog
        visible={dialog === 'reset'}
        title="Reset to example values?"
        message="This replaces your current inputs with the example values. Saved calculations are not affected."
        confirmLabel="Reset"
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          form.reset(def.defaults());
          clearDraft(def.id);
          setIsExample(true);
          setDialog(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  stickyBar: { minHeight: 68, flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
});
