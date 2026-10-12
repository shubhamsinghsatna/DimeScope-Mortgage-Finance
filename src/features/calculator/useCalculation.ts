import { useMemo, useState } from 'react';
import type { Resolver } from 'react-hook-form';

import type { AnyCalculator, CalcResult, FieldIssue, Values } from '@/calculators/types';
import { validateValues } from '@/calculators/validation';
import { isCalculationError } from '@/domain/math/errors';

export type CalculationState =
  | { kind: 'ok'; result: CalcResult; data: Values }
  | { kind: 'invalid'; issues: FieldIssue[]; lastResult: CalcResult | null }
  | { kind: 'error'; message: string; field?: string; lastResult: CalcResult | null };

/** Zod-backed React Hook Form resolver built from the calculator's field definitions. */
export function calculatorResolver(def: AnyCalculator): Resolver<Values> {
  return async (values) => {
    const v = validateValues(def, values);
    if (v.ok) return { values: v.data, errors: {} };
    const errors: Record<string, { type: string; message: string }> = {};
    for (const issue of v.issues) errors[issue.path] ??= { type: 'validation', message: issue.message };
    return { values: {}, errors: errors as never };
  };
}

/**
 * Runs validation + the pure calculation on (debounced) values. Raw exceptions are
 * never shown to users: CalculationErrors carry friendly messages; anything else
 * becomes a generic message.
 */
export function useCalculation(def: AnyCalculator | undefined, values: Values | undefined): CalculationState | null {
  const current = useMemo(() => {
    if (!def || !values) return null;
    const v = validateValues(def, values);
    if (!v.ok) return { kind: 'invalid' as const, issues: v.issues };
    try {
      return { kind: 'ok' as const, result: def.compute(v.data), data: v.data };
    } catch (e) {
      if (isCalculationError(e)) return { kind: 'error' as const, message: e.message, field: e.field };
      if (__DEV__) console.warn(`[${def.id}] calculation failed`, e instanceof Error ? e.message : e);
      return { kind: 'error' as const, message: 'These inputs could not be calculated. Check the values and try again.' };
    }
  }, [def, values]);

  // Remember the last successful result so the screen does not flash empty while editing
  // (React's documented pattern for storing information from previous renders).
  const [lastResult, setLastResult] = useState<CalcResult | null>(null);
  if (current?.kind === 'ok' && current.result !== lastResult) setLastResult(current.result);

  if (!current) return null;
  if (current.kind === 'ok') return current;
  return { ...current, lastResult };
}

/** Merge saved inputs onto current defaults so older saved scenarios still open after schema changes. */
export function mergeWithDefaults(def: AnyCalculator, saved: Record<string, unknown>): Values {
  const defaults = def.defaults();
  const merged: Values = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const v = saved[key];
    const d = defaults[key];
    if (v === undefined || v === null) continue;
    if (Array.isArray(d) && !Array.isArray(v)) continue;
    if (typeof d === 'number' && typeof v !== 'number') continue;
    if (typeof d === 'string' && typeof v !== 'string') continue;
    if (typeof d === 'boolean' && typeof v !== 'boolean') continue;
    merged[key] = v as Values[string];
  }
  return merged;
}
