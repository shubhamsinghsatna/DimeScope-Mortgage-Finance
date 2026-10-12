import type { ValueFormat } from '@/domain/formatting/format';
import { formatCurrency, formatDate, formatDuration, formatPercent } from '@/domain/formatting/format';
import { type ScheduleRow, summarizeByYear } from '@/domain/calculations/amortization';
import { firstOfNextMonth, todayISO } from '@/domain/math/dates';

import type { BarChartSpec, CalcResult, LineChartSpec, Metric, TableSpec, Tone } from './types';

export const metric = (
  label: string,
  value: number | string,
  format: ValueFormat = 'currency',
  extra: Partial<Metric> & { caption?: string } = {},
): Metric & { caption?: string } => ({
  label,
  value,
  format,
  ...extra,
});

export const toneFor = (value: number, goodWhenPositive = true): Tone => {
  if (Math.abs(value) < 0.005) return 'neutral';
  return value > 0 === goodWhenPositive ? 'positive' : 'negative';
};

/** Shorthand formatters for insight sentences (raw values stay in metrics). */
export const $ = (n: number) => formatCurrency(n, { showCents: Math.abs(n) < 1000 });
export const $c = (n: number) => formatCurrency(n);
export const pct = (n: number, digits = 2) => formatPercent(n, { digits });
export const dur = (months: number) => formatDuration(months);
export const date = (iso: string | null | undefined) => (iso ? formatDate(iso) : '—');

export const today = () => todayISO();
export const nextMonthStart = () => firstOfNextMonth(todayISO());

export const emptyResult = (primary: CalcResult['primary']): CalcResult => ({
  primary,
  metrics: [],
  sections: [],
  charts: [],
  tables: [],
  insights: [],
  warnings: [],
});

/* -------------------------------------------------------------------------- */
/*                            Schedules & charts                              */
/* -------------------------------------------------------------------------- */

export function scheduleTables(rows: ScheduleRow[], periodsPerYear: number, idPrefix = 'schedule', title = 'Payment schedule'): TableSpec[] {
  const showExtra = rows.some((r) => r.extra > 0);
  const periodic: TableSpec = {
    id: `${idPrefix}-periodic`,
    title,
    previewRows: 12,
    columns: [
      { key: 'period', label: '#', format: 'integer' },
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'openingBalance', label: 'Opening balance', format: 'currencyCents' },
      { key: 'payment', label: 'Payment', format: 'currencyCents' },
      { key: 'interest', label: 'Interest', format: 'currencyCents' },
      { key: 'principal', label: 'Principal', format: 'currencyCents' },
      ...(showExtra ? [{ key: 'extra', label: 'Extra principal', format: 'currencyCents' as const }] : []),
      { key: 'closingBalance', label: 'Closing balance', format: 'currencyCents' },
      { key: 'cumulativeInterest', label: 'Cumulative interest', format: 'currencyCents' },
      { key: 'cumulativePrincipal', label: 'Cumulative principal', format: 'currencyCents' },
    ],
    rows: rows.map((r) => ({ ...r })),
  };
  const annual: TableSpec = {
    id: `${idPrefix}-annual`,
    title: 'Annual summary',
    previewRows: 10,
    columns: [
      { key: 'year', label: 'Year', format: 'integer' },
      { key: 'calendarYear', label: 'Ends', format: 'text' },
      { key: 'payments', label: 'Paid', format: 'currencyCents' },
      { key: 'interest', label: 'Interest', format: 'currencyCents' },
      { key: 'principal', label: 'Principal', format: 'currencyCents' },
      ...(showExtra ? [{ key: 'extra', label: 'Extra', format: 'currencyCents' as const }] : []),
      { key: 'endingBalance', label: 'Ending balance', format: 'currencyCents' },
    ],
    rows: summarizeByYear(rows, periodsPerYear).map((y) => ({ ...y, calendarYear: String(y.calendarYear) })),
  };
  return [annual, periodic];
}

/** Remaining balance at the end of each loan year for one or more schedules. */
export function balanceChart(title: string, series: { name: string; rows: ScheduleRow[]; principal: number; dashed?: boolean }[], periodsPerYear = 12): LineChartSpec {
  const years = Math.max(1, ...series.map((s) => Math.ceil(s.rows.length / periodsPerYear)));
  const xLabels = Array.from({ length: years + 1 }, (_, i) => String(i));
  return {
    kind: 'line',
    title,
    xTitle: 'Year',
    format: 'currencyWhole',
    area: series.length === 1,
    xLabels,
    series: series.map((s) => ({
      name: s.name,
      dashed: s.dashed,
      values: xLabels.map((_, y) => {
        if (y === 0) return s.principal;
        const idx = y * periodsPerYear - 1;
        if (idx >= s.rows.length) return 0;
        return s.rows[idx]!.closingBalance;
      }),
    })),
  };
}

/** Principal vs interest per loan year as a stacked bar chart. */
export function principalInterestChart(rows: ScheduleRow[], periodsPerYear = 12): BarChartSpec {
  const years = summarizeByYear(rows, periodsPerYear);
  return {
    kind: 'bar',
    title: 'Principal vs. interest by year',
    stacked: true,
    format: 'currencyWhole',
    categories: years.map((y) => String(y.year)),
    series: [
      { name: 'Principal', values: years.map((y) => y.principal + y.extra) },
      { name: 'Interest', values: years.map((y) => y.interest) },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/*                           Shared assumption text                           */
/* -------------------------------------------------------------------------- */

export const A = {
  estimates: 'All results are estimates based only on the values you entered.',
  monthlyInterest: 'Interest is calculated monthly as balance × (annual rate ÷ 12) and rounded to the cent; the final payment absorbs any rounding difference.',
  fixedRate: 'The interest rate stays fixed for the life of the loan.',
  constantCosts: 'Property taxes, insurance, HOA dues, and other costs are held constant; in practice they usually change over time.',
  noTaxes: 'Income-tax effects (such as the mortgage interest deduction) are not included.',
  extraToPrincipal: 'Extra payments are applied entirely to principal in the month paid. Real servicer processing, timing, or prepayment terms may differ.',
  projections: 'Projections assume a constant rate every period. Actual returns vary, can be negative, and are not guaranteed.',
  notAdvice: 'Educational estimate only — not financial, tax, or legal advice.',
  userRates: 'Rates are entered by you. DimeScope does not provide live or current market rates.',
  revolving: 'Card interest is estimated monthly as balance × APR ÷ 12. Issuers use daily balance methods, so actual interest may differ slightly.',
} as const;
