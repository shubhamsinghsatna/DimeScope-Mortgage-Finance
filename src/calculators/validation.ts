import { z } from 'zod';

import { isValidISODate } from '@/domain/math/dates';
import { formatCurrency, formatNumber } from '@/domain/formatting/format';

import type { AnyCalculator, Field, FieldIssue, ListItem, ScalarField, Values } from './types';

/**
 * Builds Zod schemas from declarative field definitions so every calculator gets
 * consistent, user-friendly validation. Empty numeric inputs arrive as NaN.
 */

const MAX_MONEY = 100_000_000_000; // $100B — guards against overflow and nonsense input

const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

const isEmptyNumber = (v: unknown) => v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));

function numeric(field: ScalarField & { min?: number; max?: number }, defaults: { min: number; max: number; integer?: boolean; fmt: (n: number) => string }) {
  const min = field.min ?? defaults.min;
  const max = field.max ?? defaults.max;
  let s = z.number({ error: `Enter ${lower(field.label)}.` }).refine(Number.isFinite, { message: `Enter a valid number for ${lower(field.label)}.` });
  if (defaults.integer) s = s.refine(Number.isInteger, { message: `${field.label} must be a whole number.` });
  s = s
    .refine((v) => v >= min, {
      message: min === 0 ? `${field.label} cannot be negative.` : min > 0 && field.type === 'term' ? 'Enter a loan term greater than zero.' : `${field.label} must be at least ${defaults.fmt(min)}.`,
    })
    .refine((v) => v <= max, { message: `${field.label} must be ${defaults.fmt(max)} or less.` });
  if (field.optional) return z.preprocess((v) => (isEmptyNumber(v) ? 0 : v), s);
  return s;
}

const pct = (n: number) => `${formatNumber(n, { digits: 3 })}%`;

export function scalarSchema(field: ScalarField): z.ZodType {
  switch (field.type) {
    case 'currency':
      return numeric(field, { min: field.allowNegative ? -MAX_MONEY : 0, max: MAX_MONEY, fmt: (n) => formatCurrency(n, { showCents: false }) });
    case 'percent':
      return numeric(field, { min: 0, max: 100, fmt: pct });
    case 'number':
      return numeric(field, { min: 0, max: 1e9, fmt: (n) => formatNumber(n) });
    case 'integer':
      return numeric(field, { min: 0, max: 1e9, integer: true, fmt: (n) => formatNumber(n) });
    case 'term':
      return numeric(field, { min: 1, max: 50, fmt: (n) => `${formatNumber(n)} years` });
    case 'duration':
      return numeric(field, { min: 1, max: 1200, integer: true, fmt: (n) => `${formatNumber(n)} months` });
    case 'date':
      return z.string({ error: `Choose ${lower(field.label)}.` }).refine(isValidISODate, { message: `Choose a valid ${lower(field.label)}.` });
    case 'select':
      return z.string().refine((v) => field.options.some((o) => o.value === v), { message: `Choose ${lower(field.label)}.` });
    case 'toggle':
      return z.boolean();
    case 'text': {
      const s = z.string().max(field.maxLength ?? 60, `${field.label} is too long.`);
      return field.optional ? s : s.refine((v) => v.trim().length > 0, { message: `Enter ${lower(field.label)}.` });
    }
    case 'amountOrPercent':
      return z
        .object({
          mode: z.enum(['amount', 'percent']),
          value: z.preprocess((v) => (isEmptyNumber(v) && field.optional ? 0 : v), z.number({ error: `Enter ${lower(field.label)}.` }).refine(Number.isFinite, { message: `Enter ${lower(field.label)}.` })),
        })
        .refine((v) => v.value >= 0, { message: `${field.label} cannot be negative.`, path: ['value'] })
        .refine((v) => v.mode === 'amount' || v.value <= 100, { message: `${field.label} cannot exceed 100%.`, path: ['value'] });
  }
}

export interface ValidationSuccess {
  ok: true;
  data: Values;
}

export interface ValidationFailure {
  ok: false;
  issues: FieldIssue[];
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

const isVisible = (field: Field, values: Values) => !field.visibleIf || field.visibleIf(values);

function validateScalar(field: ScalarField, value: unknown, path: string, issues: FieldIssue[]): unknown {
  const result = scalarSchema(field).safeParse(value);
  if (result.success) return result.data;
  const first = result.error.issues[0];
  issues.push({ path, message: first?.message ?? 'Check this value.' });
  return value;
}

/** Validate visible fields, normalize optional empties to 0, then run cross-field rules. */
export function validateValues(def: AnyCalculator, values: Values): ValidationResult {
  const issues: FieldIssue[] = [];
  const data: Values = { ...values };
  for (const section of def.sections) {
    for (const field of section.fields) {
      if (!isVisible(field, values)) continue;
      const value = values[field.key];
      if (field.type === 'list') {
        const items = Array.isArray(value) ? (value as ListItem[]) : [];
        if (items.length < field.minItems) {
          issues.push({ path: field.key, message: `Add at least ${field.minItems} ${field.itemLabel.toLowerCase()}${field.minItems === 1 ? '' : 's'}.` });
        }
        if (items.length > field.maxItems) issues.push({ path: field.key, message: `You can add up to ${field.maxItems} ${field.itemLabel.toLowerCase()}s.` });
        data[field.key] = items.map((item, i) => {
          const out: ListItem = { ...item };
          for (const sub of field.fields) {
            if (sub.visibleIf && !sub.visibleIf(item as Values)) continue;
            out[sub.key] = validateScalar(sub, item[sub.key], `${field.key}.${i}.${sub.key}`, issues) as ListItem[string];
          }
          return out;
        });
      } else {
        data[field.key] = validateScalar(field, value, field.key, issues) as Values[string];
      }
    }
  }
  if (issues.length === 0 && def.validate) issues.push(...def.validate(data));
  return issues.length === 0 ? { ok: true, data } : { ok: false, issues };
}

/** Resolve an amount-or-percent field to dollars given its base value. */
export const resolveAmount = (v: { mode: 'amount' | 'percent'; value: number }, base: number): number =>
  v.mode === 'amount' ? v.value : (base * v.value) / 100;
