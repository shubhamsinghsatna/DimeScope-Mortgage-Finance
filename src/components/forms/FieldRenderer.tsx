import { memo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AmountOrPercent, Field, FieldValue, ListField, ListItem, ScalarField, Values } from '@/calculators/types';
import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup, Segmented, ToggleRow } from '@/components/ui/Controls';
import { Icon } from '@/components/ui/Icon';
import { formatCurrency, formatPercent } from '@/domain/formatting/format';
import { useTheme } from '@/theme/ThemeProvider';

import { DateInput } from './DateInput';
import { FieldShell } from './FieldShell';
import { NumericInput } from './NumericInput';

export type FieldErrors = Record<string, string>;

interface FieldProps<F extends Field = Field> {
  field: F;
  value: FieldValue;
  onChange: (value: FieldValue) => void;
  /** Errors keyed by path ("homePrice", "debts.0.balance"). */
  errors: FieldErrors;
  path: string;
  /** Full form values, for amount-or-percent base values and hints. */
  values: Values;
}

const num = (v: FieldValue | undefined) => (typeof v === 'number' ? v : Number.NaN);

/* ------------------------------ Select picker ----------------------------- */

function PickerSelect({ field, value, onChange }: { field: Extract<ScalarField, { type: 'select' }>; value: string; onChange: (v: string) => void }) {
  const { colors, radius, spacing } = useTheme();
  const [open, setOpen] = useState(false);
  const current = field.options.find((o) => o.value === value);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${field.label}: ${current?.label ?? 'not selected'}`}
        accessibilityHint="Opens a list of options"
        style={[styles.pickerBox, { borderColor: colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: spacing.md }]}
      >
        <AppText variant="number" style={styles.flex}>
          {current?.label ?? 'Choose…'}
        </AppText>
        <Icon name="chevronDown" size={18} color={colors.textMuted} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { paddingHorizontal: spacing.lg }]}>
            <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
              {field.label}
            </AppText>
            <IconButton icon="close" label="Close" onPress={() => setOpen(false)} />
          </View>
          <FlatList
            data={field.options}
            keyExtractor={(o) => o.value}
            renderItem={({ item }) => {
              const selected = item.value === value;
              return (
                <Pressable
                  onPress={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.pickerRow, { paddingHorizontal: spacing.lg, backgroundColor: selected ? colors.primarySoft : 'transparent' }]}
                >
                  <AppText variant={selected ? 'bodyStrong' : 'body'} style={styles.flex}>
                    {item.label}
                  </AppText>
                  {selected ? <Icon name="check" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

/* ------------------------------ Scalar fields ----------------------------- */

function ScalarInput({ field, value, onChange, errors, path, values }: FieldProps<ScalarField>) {
  const { colors, radius, spacing, typography } = useTheme();
  const error = errors[path];
  const invalid = !!error;
  switch (field.type) {
    case 'currency':
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <NumericInput value={num(value)} onChange={onChange} prefix="$" allowNegative={field.allowNegative} maxDecimals={2} accessibilityLabel={`${field.label}, dollars`} invalid={invalid} />
        </FieldShell>
      );
    case 'percent':
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <NumericInput value={num(value)} onChange={onChange} suffix="%" allowNegative={(field.min ?? 0) < 0} maxDecimals={4} grouped={false} accessibilityLabel={`${field.label}, percent`} invalid={invalid} />
        </FieldShell>
      );
    case 'number':
    case 'integer':
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <NumericInput value={num(value)} onChange={onChange} suffix={field.suffix} allowDecimal={field.type === 'number'} allowNegative={(field.min ?? 0) < 0} accessibilityLabel={field.label} invalid={invalid} />
        </FieldShell>
      );
    case 'term': {
      const years = num(value);
      const presets = field.presets ?? [10, 15, 20, 25, 30];
      const isPreset = presets.includes(years);
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <ChipGroup
            label={field.label}
            options={[...presets.map((p) => ({ value: String(p), label: `${p} yr` })), { value: 'custom', label: 'Custom' }]}
            value={isPreset ? String(years) : 'custom'}
            onChange={(v) => (v === 'custom' ? onChange(isPreset ? Number.NaN : years) : onChange(Number(v)))}
          />
          {!isPreset ? <NumericInput value={years} onChange={onChange} suffix="years" maxDecimals={2} accessibilityLabel={`${field.label}, custom years`} invalid={invalid} /> : null}
        </FieldShell>
      );
    }
    case 'duration': {
      const months = num(value);
      const y = Number.isFinite(months) ? Math.floor(months / 12) : Number.NaN;
      const m = Number.isFinite(months) ? Math.round(months - y * 12) : Number.NaN;
      const combine = (yy: number, mm: number) => onChange(!Number.isFinite(yy) && !Number.isFinite(mm) ? Number.NaN : (Number.isFinite(yy) ? yy : 0) * 12 + (Number.isFinite(mm) ? mm : 0));
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <View style={[styles.row, { gap: spacing.sm }]}>
            <View style={styles.flex}>
              <NumericInput value={y} onChange={(yy) => combine(yy, m)} suffix="yrs" allowDecimal={false} accessibilityLabel={`${field.label}, years`} invalid={invalid} />
            </View>
            <View style={styles.flex}>
              <NumericInput value={m} onChange={(mm) => combine(y, mm)} suffix="mos" allowDecimal={false} accessibilityLabel={`${field.label}, months`} invalid={invalid} />
            </View>
          </View>
        </FieldShell>
      );
    }
    case 'date':
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <DateInput value={String(value ?? '')} onChange={onChange} accessibilityLabel={field.label} invalid={invalid} />
        </FieldShell>
      );
    case 'select': {
      const v = String(value ?? '');
      const display = field.display ?? (field.options.length <= 3 ? 'segmented' : 'chips');
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          {display === 'segmented' ? (
            <Segmented label={field.label} options={field.options} value={v} onChange={onChange} />
          ) : display === 'picker' ? (
            <PickerSelect field={field} value={v} onChange={onChange} />
          ) : (
            <ChipGroup label={field.label} options={field.options} value={v} onChange={onChange} />
          )}
        </FieldShell>
      );
    }
    case 'toggle':
      return <ToggleRow label={field.label} description={field.description ?? field.help} value={value === true} onChange={onChange} />;
    case 'text':
      return (
        <FieldShell label={field.label} help={field.help} error={error}>
          <TextInput
            value={String(value ?? '')}
            onChangeText={onChange}
            maxLength={field.maxLength ?? 60}
            placeholder={field.placeholder}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={field.label}
            maxFontSizeMultiplier={1.6}
            style={[typography.body, styles.text, { color: colors.text, borderColor: invalid ? colors.error : colors.borderStrong, borderRadius: radius.md, paddingHorizontal: spacing.md, backgroundColor: colors.surface }]}
          />
        </FieldShell>
      );
    case 'amountOrPercent': {
      const v = (value as AmountOrPercent | undefined) ?? { mode: 'amount', value: Number.NaN };
      const base = num(values[field.baseKey]);
      const counterpart =
        Number.isFinite(v.value) && Number.isFinite(base) && base > 0
          ? v.mode === 'amount'
            ? `${formatPercent((v.value / base) * 100, { digits: 2 })} of ${field.baseLabel}`
            : `${formatCurrency((base * v.value) / 100, { showCents: false })}`
          : undefined;
      const switchMode = (mode: string) => {
        if (mode === v.mode) return;
        // Convert the current value so the dollar amount stays the same.
        const converted = Number.isFinite(v.value) && base > 0 ? (mode === 'percent' ? Math.round((v.value / base) * 10000) / 100 : Math.round((base * v.value) / 100)) : v.value;
        onChange({ mode: mode as AmountOrPercent['mode'], value: converted });
      };
      return (
        <FieldShell label={field.label} help={field.help} error={errors[`${path}.value`] ?? error} hint={counterpart ? `= ${counterpart}` : undefined}>
          <View style={[styles.row, { gap: spacing.sm }]}>
            <View style={styles.flex}>
              <NumericInput
                value={v.value}
                onChange={(n) => onChange({ mode: v.mode, value: n })}
                prefix={v.mode === 'amount' ? '$' : undefined}
                suffix={v.mode === 'percent' ? '%' : undefined}
                maxDecimals={2}
                grouped={v.mode === 'amount'}
                accessibilityLabel={`${field.label}, ${v.mode === 'amount' ? 'dollars' : 'percent'}`}
                invalid={invalid}
              />
            </View>
            <View style={styles.modeSwitch}>
              <Segmented label={`${field.label} unit`} options={[{ value: 'amount', label: '$' }, { value: 'percent', label: '%' }]} value={v.mode} onChange={switchMode} />
            </View>
          </View>
        </FieldShell>
      );
    }
  }
}

/* ------------------------------- List field ------------------------------- */

function ListInput({ field, value, onChange, errors, path }: FieldProps<ListField>) {
  const { spacing } = useTheme();
  const items = Array.isArray(value) ? (value as ListItem[]) : [];
  const update = (i: number, key: string, v: FieldValue) => onChange(items.map((it, idx) => (idx === i ? { ...it, [key]: v as ListItem[string] } : it)));
  return (
    <View style={{ gap: spacing.md }}>
      {errors[path] ? (
        <AppText variant="caption" color="error" accessibilityRole="alert">
          {errors[path]}
        </AppText>
      ) : null}
      {items.map((item, i) => (
        <Card key={i} style={{ gap: spacing.md }}>
          <View style={styles.row}>
            <AppText variant="subheading" style={styles.flex} accessibilityRole="header">
              {String(item.name ?? item.label ?? `${field.itemLabel} ${i + 1}`)}
            </AppText>
            {items.length > field.minItems ? <IconButton icon="trash" size={18} label={`Remove ${field.itemLabel.toLowerCase()} ${i + 1}`} onPress={() => onChange(items.filter((_, idx) => idx !== i))} /> : null}
          </View>
          {field.fields
            .filter((sub) => !sub.visibleIf || sub.visibleIf(item as Values))
            .map((sub) => (
              <ScalarInput key={sub.key} field={sub} value={item[sub.key] as FieldValue} onChange={(v) => update(i, sub.key, v)} errors={errors} path={`${path}.${i}.${sub.key}`} values={item as Values} />
            ))}
        </Card>
      ))}
      {items.length < field.maxItems ? <Button label={`Add ${field.itemLabel.toLowerCase()}`} icon="plus" variant="secondary" onPress={() => onChange([...items, field.newItem(items.length)])} /> : null}
    </View>
  );
}

export const FieldRenderer = memo(function FieldRenderer(props: FieldProps) {
  if (props.field.type === 'list') return <ListInput {...(props as FieldProps<ListField>)} />;
  return <ScalarInput {...(props as FieldProps<ScalarField>)} />;
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { minHeight: 52, borderWidth: 1 },
  modeSwitch: { width: 104 },
  pickerBox: { minHeight: 52, borderWidth: 1, flexDirection: 'row', alignItems: 'center' },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  pickerRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center' },
});
