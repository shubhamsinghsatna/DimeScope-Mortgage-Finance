import { formatCurrency, formatDate, formatDuration, formatNumber, formatPercent, formatValue, type FormatOptions } from '@/domain/formatting/format';

import type { AnyCalculator, AmountOrPercent, CalcResult, Field, ListItem, Metric, ScalarField, Values } from './types';

/** Human-readable summary of inputs for reports, comparisons, and sharing. */
export interface InputLine {
  key: string;
  label: string;
  value: string;
  section?: string;
}

export function describeScalar(field: ScalarField, value: unknown, values: Values): string {
  switch (field.type) {
    case 'currency':
      return typeof value === 'number' && Number.isFinite(value) ? formatCurrency(value) : '—';
    case 'percent':
      return typeof value === 'number' && Number.isFinite(value) ? formatPercent(value, { digits: 3 }).replace(/0+%$/, '%').replace(/\.%$/, '%') : '—';
    case 'number':
    case 'integer':
      return typeof value === 'number' && Number.isFinite(value) ? `${formatNumber(value)}${field.suffix ? ` ${field.suffix}` : ''}` : '—';
    case 'term':
      return typeof value === 'number' ? `${formatNumber(value)} years` : '—';
    case 'duration':
      return typeof value === 'number' ? formatDuration(value) : '—';
    case 'date':
      return typeof value === 'string' ? formatDate(value) : '—';
    case 'select':
      return field.options.find((o) => o.value === value)?.label ?? String(value ?? '—');
    case 'toggle':
      return value ? 'Yes' : 'No';
    case 'text':
      return String(value ?? '');
    case 'amountOrPercent': {
      const v = value as AmountOrPercent | undefined;
      if (!v || !Number.isFinite(v.value)) return '—';
      const base = Number(values[field.baseKey]);
      if (v.mode === 'amount') return `${formatCurrency(v.value)}${base > 0 ? ` (${formatPercent((v.value / base) * 100)})` : ''}`;
      return `${formatPercent(v.value)}${base > 0 ? ` (${formatCurrency((base * v.value) / 100)})` : ''}`;
    }
  }
}

const visible = (f: Field, values: Values) => !f.visibleIf || f.visibleIf(values);

export function describeInputs(def: AnyCalculator, values: Values): InputLine[] {
  const lines: InputLine[] = [];
  for (const section of def.sections) {
    for (const field of section.fields) {
      if (!visible(field, values)) continue;
      if (field.type === 'list') {
        const items = (values[field.key] as ListItem[] | undefined) ?? [];
        items.forEach((item, i) => {
          const name = String(item.name ?? item.label ?? `${field.itemLabel} ${i + 1}`);
          const parts = field.fields.filter((f) => f.key !== 'name' && f.key !== 'label' && visible(f, item as Values)).map((f) => `${f.label}: ${describeScalar(f, item[f.key], item as Values)}`);
          lines.push({ key: `${field.key}.${i}`, label: name, value: parts.join(' · '), section: section.title });
        });
      } else {
        lines.push({ key: field.key, label: field.label, value: describeScalar(field, values[field.key], values), section: section.title });
      }
    }
  }
  return lines;
}

export const formatMetric = (m: Metric, options: FormatOptions = {}) => formatValue(m.value, m.format, { digits: m.digits, signed: m.signed, ...options });

/** Compact snapshot stored with saved scenarios (used for lists and comparisons). */
export function snapshotOf(result: CalcResult) {
  return {
    primary: { label: result.primary.label, value: result.primary.value, format: result.primary.format },
    metrics: result.metrics.map((m) => ({ label: m.label, value: m.value, format: m.format })),
  };
}
