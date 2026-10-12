import type { ValueFormat } from '@/domain/formatting/format';
import type { IconName } from '@/components/ui/Icon';

/* -------------------------------------------------------------------------- */
/*                                 Categories                                 */
/* -------------------------------------------------------------------------- */

export type CategoryId = 'mortgage' | 'loans' | 'savings' | 'retirement' | 'income' | 'budget';

export interface CategoryDefinition {
  id: CategoryId;
  title: string;
  description: string;
  icon: IconName;
  keywords: string[];
}

/* -------------------------------------------------------------------------- */
/*                                   Inputs                                   */
/* -------------------------------------------------------------------------- */

export type AmountOrPercent = { mode: 'amount' | 'percent'; value: number };

export type FieldValue = number | string | boolean | AmountOrPercent | ListItem[];
export type ListItem = Record<string, number | string | boolean>;
export type Values = Record<string, FieldValue>;

interface BaseField {
  key: string;
  label: string;
  /** Short help shown in an info tooltip. */
  help?: string;
  /** Optional numeric fields default to 0 when left empty. */
  optional?: boolean;
  /** Hide the field unless this returns true for the current values. */
  visibleIf?: (values: Values) => boolean;
}

export interface CurrencyField extends BaseField {
  type: 'currency';
  min?: number;
  max?: number;
  allowNegative?: boolean;
}

export interface PercentField extends BaseField {
  type: 'percent';
  min?: number;
  max?: number;
}

export interface NumberField extends BaseField {
  type: 'number' | 'integer';
  min?: number;
  max?: number;
  suffix?: string;
}

/** Loan term in years with quick presets (10/15/20/25/30) plus a custom value. */
export interface TermField extends BaseField {
  type: 'term';
  presets?: number[];
  min?: number;
  max?: number;
}

/** A duration stored as whole months, edited as years + months. */
export interface DurationField extends BaseField {
  type: 'duration';
  min?: number;
  max?: number;
}

export interface DateField extends BaseField {
  type: 'date';
}

export interface SelectField extends BaseField {
  type: 'select';
  options: { value: string; label: string }[];
  /** 'segmented' for ≤ 4 short options; 'chips' otherwise. */
  display?: 'segmented' | 'chips' | 'picker';
}

export interface ToggleField extends BaseField {
  type: 'toggle';
  description?: string;
}

/** Dollar amount OR percent of another field (e.g. down payment of home price). */
export interface AmountOrPercentField extends BaseField {
  type: 'amountOrPercent';
  baseKey: string;
  baseLabel: string;
}

export interface TextField extends BaseField {
  type: 'text';
  maxLength?: number;
  placeholder?: string;
}

export type ScalarField =
  | CurrencyField
  | PercentField
  | NumberField
  | TermField
  | DurationField
  | DateField
  | SelectField
  | ToggleField
  | AmountOrPercentField
  | TextField;

export interface ListField extends BaseField {
  type: 'list';
  itemLabel: string;
  fields: ScalarField[];
  minItems: number;
  maxItems: number;
  newItem: (index: number) => ListItem;
}

export type Field = ScalarField | ListField;

export interface FieldSection {
  title?: string;
  description?: string;
  fields: Field[];
  /** Start collapsed (advanced options). */
  collapsed?: boolean;
}

export interface FieldIssue {
  path: string;
  message: string;
}

/* -------------------------------------------------------------------------- */
/*                                  Results                                   */
/* -------------------------------------------------------------------------- */

export type Tone = 'positive' | 'negative' | 'warning' | 'neutral' | 'primary';

export interface Metric {
  label: string;
  value: number | string;
  format: ValueFormat;
  tone?: Tone;
  hint?: string;
  digits?: number;
  signed?: boolean;
}

export interface ResultSection {
  title: string;
  rows: Metric[];
  total?: Metric;
  note?: string;
}

export interface DonutChartSpec {
  kind: 'donut';
  title: string;
  slices: { label: string; value: number }[];
  format: ValueFormat;
  centerLabel?: string;
  centerValue?: Metric;
}

export interface LineChartSpec {
  kind: 'line';
  title: string;
  xLabels: string[];
  series: { name: string; values: number[]; dashed?: boolean }[];
  format: ValueFormat;
  area?: boolean;
  xTitle?: string;
}

export interface BarChartSpec {
  kind: 'bar';
  title: string;
  categories: string[];
  series: { name: string; values: number[] }[];
  format: ValueFormat;
  stacked?: boolean;
  horizontal?: boolean;
}

export type ChartSpec = DonutChartSpec | LineChartSpec | BarChartSpec;

export interface TableColumn {
  key: string;
  label: string;
  format: ValueFormat;
  digits?: number;
}

export interface TableSpec {
  id: string;
  title: string;
  columns: TableColumn[];
  rows: Record<string, number | string>[];
  /** Rows shown inline before "View all". */
  previewRows?: number;
}

export interface CalcResult {
  primary: Metric & { caption?: string };
  metrics: Metric[];
  sections: ResultSection[];
  charts: ChartSpec[];
  tables: TableSpec[];
  /** Deterministic, value-based observations. Never generic advice. */
  insights: string[];
  warnings: string[];
}

/* -------------------------------------------------------------------------- */
/*                              Calculator model                              */
/* -------------------------------------------------------------------------- */

export type CalculatorAction = 'trackGoal' | 'netWorthSnapshot' | 'subscriptionReminders';

export interface CalculatorDefinition<I extends Values = Values> {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  category: CategoryId;
  icon: IconName;
  keywords: string[];
  /** Increment when inputs change shape; saved scenarios record it. */
  version: number;
  popular?: boolean;
  sections: FieldSection[];
  /** Example values shown on first open (explicitly labeled as examples). */
  defaults: () => I;
  validate?: (input: I) => FieldIssue[];
  compute: (input: I) => CalcResult;
  /** Plain-English explanation of the formula. */
  formula?: string;
  assumptions: string[];
  disclaimer?: string;
  glossary?: string[];
  actions?: CalculatorAction[];
  /** Whether saved scenarios of this calculator can be compared side by side. */
  comparable?: boolean;
}

/** Erases the input type for storage in the registry. */
export type AnyCalculator = CalculatorDefinition<Values>;

export const defineCalculator = <I extends Values>(def: CalculatorDefinition<I>): AnyCalculator => def as unknown as AnyCalculator;
