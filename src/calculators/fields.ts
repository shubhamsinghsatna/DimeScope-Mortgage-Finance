import type {
  AmountOrPercentField,
  CurrencyField,
  DateField,
  DurationField,
  ListField,
  NumberField,
  PercentField,
  SelectField,
  TermField,
  TextField,
  ToggleField,
} from './types';

type Extra<T> = Omit<Partial<T>, 'type' | 'key' | 'label'>;

export const currency = (key: string, label: string, extra: Extra<CurrencyField> = {}): CurrencyField => ({ type: 'currency', key, label, ...extra });
export const percent = (key: string, label: string, extra: Extra<PercentField> = {}): PercentField => ({ type: 'percent', key, label, ...extra });
export const number = (key: string, label: string, extra: Extra<NumberField> = {}): NumberField => ({ type: 'number', key, label, ...extra });
export const integer = (key: string, label: string, extra: Extra<NumberField> = {}): NumberField => ({ type: 'integer', key, label, ...extra });
export const term = (key = 'termYears', label = 'Loan term', extra: Extra<TermField> = {}): TermField => ({ type: 'term', key, label, presets: [10, 15, 20, 25, 30], ...extra });
export const duration = (key: string, label: string, extra: Extra<DurationField> = {}): DurationField => ({ type: 'duration', key, label, ...extra });
export const date = (key: string, label: string, extra: Extra<DateField> = {}): DateField => ({ type: 'date', key, label, ...extra });
export const toggle = (key: string, label: string, extra: Extra<ToggleField> = {}): ToggleField => ({ type: 'toggle', key, label, ...extra });
export const text = (key: string, label: string, extra: Extra<TextField> = {}): TextField => ({ type: 'text', key, label, ...extra });
export const select = (key: string, label: string, options: [string, string][], extra: Extra<SelectField> = {}): SelectField => ({
  type: 'select',
  key,
  label,
  options: options.map(([value, l]) => ({ value, label: l })),
  ...extra,
});
export const amountOrPercent = (key: string, label: string, baseKey: string, baseLabel: string, extra: Extra<AmountOrPercentField> = {}): AmountOrPercentField => ({
  type: 'amountOrPercent',
  key,
  label,
  baseKey,
  baseLabel,
  ...extra,
});
export const list = (key: string, label: string, extra: Omit<ListField, 'type' | 'key' | 'label'>): ListField => ({ type: 'list', key, label, ...extra });

export const FREQUENCY_OPTIONS: [string, string][] = [
  ['monthly', 'Monthly'],
  ['biweekly', 'Biweekly'],
  ['semimonthly', 'Semi-monthly'],
  ['weekly', 'Weekly'],
  ['quarterly', 'Quarterly'],
  ['annually', 'Annually'],
];

export const MONTH_OPTIONS: [string, string][] = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => [String(i + 1), m]);
