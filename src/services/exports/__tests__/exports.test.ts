import { describeInputs } from '@/calculators/describe';
import { CALCULATORS, getCalculator } from '@/calculators/registry';
import { validateValues } from '@/calculators/validation';

import { escapeCsvCell, tableToCsv } from '../csv';
import { APP_DISCLAIMER, buildCalculatorReport, buildComparisonReport, chartToSvg } from '../report';

describe('CSV', () => {
  it('escapes quotes, commas, newlines and neutralizes formulas', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvCell(1798.65)).toBe('1798.65');
    expect(escapeCsvCell(Number.NaN)).toBe('');
  });
  it('writes a machine-readable amortization schedule', () => {
    const def = getCalculator('amortization')!;
    const v = validateValues(def, def.defaults());
    if (!v.ok) throw new Error('invalid defaults');
    const r = def.compute(v.data);
    const csv = tableToCsv(r.tables.find((t) => t.id === 'schedule-periodic')!);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(361);
    expect(lines[0]).toContain('Opening balance');
    expect(lines[1]).not.toContain('$');
    expect(lines[360]!.split(',').at(-3)).toBe('0'); // closing balance of the last payment
  });
});

describe('PDF report HTML', () => {
  const mortgage = getCalculator('mortgage')!;
  const v = validateValues(mortgage, mortgage.defaults());
  if (!v.ok) throw new Error('invalid defaults');
  const result = mortgage.compute(v.data);
  const inputs = describeInputs(mortgage, v.data);

  it('includes name, inputs, results, schedule, assumptions and disclaimer', () => {
    const html = buildCalculatorReport({ title: mortgage.title, scenarioName: 'My First House', inputs, result, assumptions: mortgage.assumptions });
    expect(html).toContain('My First House');
    expect(html).toContain('Home price');
    expect(html).toContain('$2,672.62');
    expect(html).toContain('Payment schedule');
    expect(html).toContain(APP_DISCLAIMER);
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('escapes user-provided text', () => {
    const html = buildCalculatorReport({ title: mortgage.title, scenarioName: '<script>alert(1)</script>', inputs, result, assumptions: [] });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('caps very long schedules in the PDF and points to CSV', () => {
    const amort = getCalculator('amortization')!;
    const d = { ...amort.defaults(), frequency: 'weekly' };
    const vv = validateValues(amort, d);
    if (!vv.ok) throw new Error('invalid');
    const html = buildCalculatorReport({ title: amort.title, inputs: describeInputs(amort, vv.data), result: amort.compute(vv.data), assumptions: [], maxTableRows: 600 });
    expect(html).toContain('Export CSV for the complete table');
  });

  it('renders every chart of every calculator to SVG without NaN', () => {
    for (const def of CALCULATORS) {
      const vv = validateValues(def, def.defaults());
      if (!vv.ok) continue;
      for (const chart of def.compute(vv.data).charts) {
        const svg = chartToSvg(chart);
        expect(svg.startsWith('<svg')).toBe(true);
        expect(svg).not.toContain('NaN');
      }
    }
  });

  it('builds a side-by-side comparison', () => {
    const v2 = validateValues(mortgage, { ...mortgage.defaults(), annualRate: 5.75 });
    if (!v2.ok) throw new Error('invalid');
    const html = buildComparisonReport(mortgage.title, [
      { name: 'My First House', inputs, result },
      { name: 'At 5.75%', inputs: describeInputs(mortgage, v2.data), result: mortgage.compute(v2.data) },
    ]);
    expect(html).toContain('At 5.75%');
    expect(html).toContain('$1,867.43');
    expect(html).toContain('font-weight:700'); // differing inputs highlighted
  });
});
