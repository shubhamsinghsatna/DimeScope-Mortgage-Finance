import { StyleSheet, TextInput, View } from 'react-native';

import { DateInput } from '@/components/forms/DateInput';
import { FieldShell } from '@/components/forms/FieldShell';
import { NumericInput } from '@/components/forms/NumericInput';
import { useTheme } from '@/theme/ThemeProvider';

/** Small, self-contained form fields for planning dialogs. */
export function MoneyField({ label, value, onChange, error }: { label: string; value: number; onChange: (n: number) => void; error?: string }) {
  return (
    <FieldShell label={label} error={error}>
      <NumericInput value={value} onChange={onChange} prefix="$" maxDecimals={2} accessibilityLabel={`${label}, dollars`} invalid={!!error} compact />
    </FieldShell>
  );
}

export function RateField({ label, value, onChange, error }: { label: string; value: number; onChange: (n: number) => void; error?: string }) {
  return (
    <FieldShell label={label} error={error}>
      <NumericInput value={value} onChange={onChange} suffix="%" grouped={false} accessibilityLabel={`${label}, percent`} invalid={!!error} compact />
    </FieldShell>
  );
}

export function CountField({ label, value, onChange, suffix, error }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; error?: string }) {
  return (
    <FieldShell label={label} error={error}>
      <NumericInput value={value} onChange={onChange} suffix={suffix} allowDecimal={false} accessibilityLabel={label} invalid={!!error} compact />
    </FieldShell>
  );
}

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (iso: string) => void }) {
  return (
    <FieldShell label={label}>
      <DateInput value={value} onChange={onChange} accessibilityLabel={label} />
    </FieldShell>
  );
}

export function NameField({ label, value, onChange, error, maxLength = 40 }: { label: string; value: string; onChange: (s: string) => void; error?: string; maxLength?: number }) {
  const { colors, radius, spacing, typography } = useTheme();
  return (
    <FieldShell label={label} error={error}>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        style={[typography.body, styles.input, { color: colors.text, borderColor: error ? colors.error : colors.borderStrong, borderRadius: radius.md, paddingHorizontal: spacing.md, backgroundColor: colors.surface }]}
      />
    </FieldShell>
  );
}

export function ProgressBar({ fraction, tone = 'primary', label }: { fraction: number; tone?: 'primary' | 'success' | 'warning'; label: string }) {
  const { colors, radius } = useTheme();
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const color = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.primary;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(f * 100) }}
      style={[styles.track, { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill }]}
    >
      <View style={{ width: `${f * 100}%`, height: '100%', backgroundColor: color, borderRadius: radius.pill }} />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 44, borderWidth: 1 },
  track: { height: 10, overflow: 'hidden' },
});
