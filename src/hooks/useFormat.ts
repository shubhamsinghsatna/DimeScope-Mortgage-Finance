import { useCallback } from 'react';

import { type FormatOptions, type ValueFormat, formatValue } from '@/domain/formatting/format';
import { useAppStore } from '@/stores/appStore';

/** Formatter bound to the user's decimal-display preference. */
export function useFormat() {
  const showCents = useAppStore((s) => s.preferences.decimalPreference === 'cents');
  return useCallback(
    (value: number | string, format: ValueFormat, options: FormatOptions = {}) => formatValue(value, format, { showCents, ...options }),
    [showCents],
  );
}
