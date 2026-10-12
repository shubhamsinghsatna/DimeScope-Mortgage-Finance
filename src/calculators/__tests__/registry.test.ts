import { searchCalculators } from '@/features/search/search';
import { GLOSSARY } from '@/features/glossary/glossary';

import { CALCULATORS, CATEGORIES, getCalculator } from '../registry';
import type { CalcResult, Values } from '../types';
import { validateValues } from '../validation';

const collectNumbers = (value: unknown, path: string, out: { path: string; value: number }[]) => {
  if (typeof value === 'number') out.push({ path, value });
  else if (Array.isArray(value)) value.forEach((v, i) => collectNumbers(v, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) collectNumbers(v, `${path}.${k}`, out);
};

describe('calculator registry', () => {
  it('has unique ids and valid categories', () => {
    const ids = CALCULATORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CALCULATORS) expect(CATEGORIES.some((cat) => cat.id === c.category)).toBe(true);
    expect(CALCULATORS.length).toBeGreaterThanOrEqual(60);
  });

  it('every glossary reference exists', () => {
    const ids = new Set(GLOSSARY.map((g) => g.id));
    for (const c of CALCULATORS) for (const g of c.glossary ?? []) expect(ids.has(g)).toBe(true);
  });

  describe.each(CALCULATORS.map((c) => [c.id, c] as const))('%s', (_id, calc) => {
    let result: CalcResult;
    beforeAll(() => {
      const v = validateValues(calc, calc.defaults());
      if (!v.ok) throw new Error(`Default values fail validation: ${JSON.stringify(v.issues)}`);
      result = calc.compute(v.data);
    });

    it('computes from example defaults with only finite numbers', () => {
      const nums: { path: string; value: number }[] = [];
      collectNumbers(result, 'result', nums);
      const bad = nums.filter((n) => !Number.isFinite(n.value));
      expect(bad).toEqual([]);
      expect(result.primary.label.length).toBeGreaterThan(0);
    });

    it('produces consistent charts and tables', () => {
      for (const chart of result.charts) {
        if (chart.kind === 'line') for (const s of chart.series) expect(s.values).toHaveLength(chart.xLabels.length);
        if (chart.kind === 'bar') for (const s of chart.series) expect(s.values).toHaveLength(chart.categories.length);
        if (chart.kind === 'donut') for (const s of chart.slices) expect(s.value).toBeGreaterThanOrEqual(0);
      }
      for (const table of result.tables) {
        for (const row of table.rows.slice(0, 3)) for (const col of table.columns) expect(row).toHaveProperty(col.key);
      }
    });

    it('declares assumptions', () => {
      expect(calc.assumptions.length).toBeGreaterThan(0);
    });
  });
});

describe('validation', () => {
  const mortgage = getCalculator('mortgage')!;
  const base = mortgage.defaults();
  it('rejects empty required numbers with a friendly message', () => {
    const r = validateValues(mortgage, { ...base, homePrice: Number.NaN } as Values);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]!.message).toBe('Enter home price.');
  });
  it('rejects a zero loan term', () => {
    const r = validateValues(mortgage, { ...base, termYears: 0 } as Values);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.find((i) => i.path === 'termYears')!.message).toBe('Enter a loan term greater than zero.');
  });
  it('treats empty optional numbers as zero', () => {
    const r = validateValues(mortgage, { ...base, hoaMonthly: Number.NaN } as Values);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.hoaMonthly).toBe(0);
  });
  it('runs cross-field validation', () => {
    const r = validateValues(mortgage, { ...base, downPayment: { mode: 'amount', value: 999999 } } as Values);
    expect(r.ok).toBe(false);
  });
  it('skips hidden fields', () => {
    const r = validateValues(mortgage, { ...base, pmiMode: 'none', pmiRate: Number.NaN } as Values);
    expect(r.ok).toBe(true);
  });
});

describe('search', () => {
  const top = (q: string) => searchCalculators(q)[0]?.id;
  it.each([
    ['mortgage', 'mortgage'],
    ['morgage', 'mortgage'],
    ['refi', 'refinance'],
    ['refinanse', 'refinance'],
    ['car', 'auto-loan'],
    ['401k', '401k'],
    ['401(k)', '401k'],
    ['retirment', 'retirement'],
    ['snowball', 'debt-snowball'],
    ['rent or buy', 'rent-vs-buy'],
    ['cagr', 'cagr'],
  ])('"%s" → %s', (q, id) => expect(top(q)).toBe(id));
  it('matches categories and returns nothing for nonsense', () => {
    expect(searchCalculators('tax').length).toBeGreaterThanOrEqual(3);
    expect(searchCalculators('zzqxj')).toHaveLength(0);
  });
});
