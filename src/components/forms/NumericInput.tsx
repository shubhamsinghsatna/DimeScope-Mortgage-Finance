import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/theme/ThemeProvider';

export interface NumericInputProps {
  value: number;
  onChange: (value: number) => void;
  accessibilityLabel: string;
  prefix?: string;
  suffix?: string;
  allowNegative?: boolean;
  allowDecimal?: boolean;
  /** Group thousands with commas when not focused. */
  grouped?: boolean;
  maxDecimals?: number;
  invalid?: boolean;
  placeholder?: string;
  compact?: boolean;
}

const display = (value: number, grouped: boolean, maxDecimals: number) => {
  if (!Number.isFinite(value)) return '';
  return value.toLocaleString('en-US', { useGrouping: grouped, maximumFractionDigits: maxDecimals });
};

/**
 * Numeric text field. Keeps a raw text buffer while editing so partial input like
 * "6." or "-" is preserved; reports NaN when the field is empty or incomplete.
 */
export function NumericInput({
  value,
  onChange,
  accessibilityLabel,
  prefix,
  suffix,
  allowNegative = false,
  allowDecimal = true,
  grouped = true,
  maxDecimals = 4,
  invalid,
  placeholder = '0',
  compact,
}: NumericInputProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(() => display(value, grouped, maxDecimals));
  const lastEmitted = useRef(value);

  // Sync external changes (reset, load saved scenario) while not editing.
  useEffect(() => {
    if (!focused && !Object.is(value, lastEmitted.current)) {
      setText(display(value, grouped, maxDecimals));
      lastEmitted.current = value;
    }
  }, [value, focused, grouped, maxDecimals]);

  const pattern = allowNegative ? (allowDecimal ? /^-?\d*\.?\d*$/ : /^-?\d*$/) : allowDecimal ? /^\d*\.?\d*$/ : /^\d*$/;

  const handleChange = (raw: string) => {
    const cleaned = raw.replace(/[,\s$%]/g, '');
    if (!pattern.test(cleaned)) return;
    const [, decimals] = cleaned.split('.');
    if (decimals && decimals.length > maxDecimals) return;
    setText(cleaned);
    const parsed = cleaned === '' || cleaned === '-' || cleaned === '.' || cleaned === '-.' ? Number.NaN : Number(cleaned);
    lastEmitted.current = parsed;
    onChange(parsed);
  };

  return (
    <View
      style={[
        styles.box,
        {
          borderColor: invalid ? colors.error : focused ? colors.primary : colors.borderStrong,
          borderWidth: focused || invalid ? 2 : 1,
          borderRadius: radius.md,
          backgroundColor: colors.surface,
          paddingHorizontal: spacing.md - (focused || invalid ? 1 : 0),
          minHeight: compact ? 44 : 52,
        },
      ]}
    >
      {prefix ? (
        <AppText variant="number" color="muted" style={styles.affix}>
          {prefix}
        </AppText>
      ) : null}
      <TextInput
        value={focused ? text : Number.isFinite(value) ? display(value, grouped, maxDecimals) : ''}
        onChangeText={handleChange}
        onFocus={() => {
          setFocused(true);
          setText(Number.isFinite(value) ? String(value) : text);
        }}
        onBlur={() => setFocused(false)}
        keyboardType={allowNegative ? 'numbers-and-punctuation' : allowDecimal ? 'decimal-pad' : 'number-pad'}
        inputMode={allowDecimal ? 'decimal' : 'numeric'}
        returnKeyType="done"
        selectTextOnFocus
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: false }}
        maxFontSizeMultiplier={1.6}
        style={[typography.number, styles.input, { color: colors.text }]}
      />
      {suffix ? (
        <AppText variant="number" color="muted" style={styles.affix}>
          {suffix}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, paddingVertical: 10 },
  affix: { marginHorizontal: 2 },
});
