import { type InputLine, formatMetric } from '@/calculators/describe';
import type { CalcResult, ChartSpec, Metric, TableSpec } from '@/calculators/types';
import { areaPath, donutPaths, labelIndices, linePath, niceTicks, scaleLinear, valueDomain } from '@/components/charts/geometry';
import { formatCompactCurrency, formatDate, formatValue } from '@/domain/formatting/format';
import { todayISO } from '@/domain/math/dates';
import { lightColors } from '@/theme/tokens';

/**
 * Builds self-contained HTML for expo-print. Everything is inline (no network
 * fetches), so PDF export works offline.
 */

export const APP_DISCLAIMER =
  'Calculations are estimates for informational purposes only and are not financial, investment, tax, or legal advice. Actual loan terms, taxes, investment results, and other costs may differ.';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const C = lightColors;

const metricText = (m: Metric) => (typeof m.value === 'string' && m.format !== 'date' && m.format !== 'monthYear' ? m.value : formatMetric(m));

/* ------------------------------ Chart SVGs ------------------------------- */

const W = 640;
const H = 240;
const P = { top: 14, right: 14, bottom: 28, left: 64 };

export function chartToSvg(spec: ChartSpec): string {
  const color = (i: number) => C.chart[i % C.chart.length]!;
  if (spec.kind === 'donut') {
    const total = spec.slices.reduce((s, x) => s + x.value, 0);
    const arcs = donutPaths(spec.slices.map((s) => s.value), 110, 110, 100, 64);
    const legend = spec.slices
      .map((s, i) => `<g transform="translate(250, ${24 + i * 26})"><rect width="12" height="12" rx="3" fill="${color(i)}"/><text x="20" y="11" font-size="12" fill="${C.text}">${esc(s.label)} — ${esc(formatValue(s.value, spec.format))} (${total > 0 ? Math.round((s.value / total) * 100) : 0}%)</text></g>`)
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Math.max(220, 40 + spec.slices.length * 26)}" viewBox="0 0 ${W} ${Math.max(220, 40 + spec.slices.length * 26)}">${arcs.map((a, i) => (a.path ? `<path d="${a.path}" fill="${color(i)}"/>` : '')).join('')}${legend}</svg>`;
  }
  const axis = (v: number) => (spec.format.startsWith('currency') ? formatCompactCurrency(v) : String(Math.round(v * 100) / 100));
  if (spec.kind === 'line') {
    const n = spec.xLabels.length;
    const [mn, mx] = valueDomain(spec.series.map((s) => s.values), true);
    const ticks = niceTicks(mn, mx, 4);
    const y = scaleLinear([ticks[0]!, ticks[ticks.length - 1]!], [H - P.bottom, P.top]);
    const x = scaleLinear([0, Math.max(1, n - 1)], [P.left, W - P.right]);
    const grid = ticks.map((t) => `<line x1="${P.left}" x2="${W - P.right}" y1="${y(t)}" y2="${y(t)}" stroke="${C.chartGrid}"/><text x="${P.left - 6}" y="${y(t) + 4}" font-size="10" text-anchor="end" fill="${C.textMuted}">${esc(axis(t))}</text>`).join('');
    const xl = labelIndices(n, 12).map((i) => `<text x="${x(i)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="${C.textMuted}">${esc(spec.xLabels[i] ?? '')}</text>`).join('');
    const lines = spec.series
      .map((s, si) => {
        const pts = s.values.map((v, i) => ({ x: x(i), y: y(v) }));
        const area = spec.area && si === 0 ? `<path d="${areaPath(pts, y(Math.max(0, ticks[0]!)))}" fill="${color(0)}" opacity="0.14"/>` : '';
        return `${area}<path d="${linePath(pts)}" fill="none" stroke="${color(si)}" stroke-width="2.5" ${s.dashed ? 'stroke-dasharray="6,4"' : ''}/>`;
      })
      .join('');
    const legend = spec.series.length > 1 ? spec.series.map((s, i) => `<span class="lg"><i style="background:${color(i)}"></i>${esc(s.name)}</span>`).join('') : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${grid}${xl}${lines}</svg><div class="legend">${legend}</div>`;
  }
  // Bar
  const n = spec.categories.length;
  const totals = spec.categories.map((_, i) => spec.series.reduce((s, ser) => s + Math.max(0, ser.values[i] ?? 0), 0));
  const [mn, mx] = spec.stacked ? [0, Math.max(0, ...totals)] : valueDomain(spec.series.map((s) => s.values), true);
  const ticks = niceTicks(mn, mx, 4);
  const y = scaleLinear([ticks[0]!, ticks[ticks.length - 1]!], [H - P.bottom, P.top]);
  const band = (W - P.left - P.right) / Math.max(1, n);
  const grid = ticks.map((t) => `<line x1="${P.left}" x2="${W - P.right}" y1="${y(t)}" y2="${y(t)}" stroke="${C.chartGrid}"/><text x="${P.left - 6}" y="${y(t) + 4}" font-size="10" text-anchor="end" fill="${C.textMuted}">${esc(axis(t))}</text>`).join('');
  const bars = spec.categories
    .map((_, i) => {
      const inner = band * 0.7;
      const xs = P.left + i * band + (band - inner) / 2;
      if (spec.stacked) {
        let acc = 0;
        return spec.series
          .map((s, si) => {
            const v = Math.max(0, s.values[i] ?? 0);
            const top = y(acc + v);
            const bot = y(acc);
            acc += v;
            return `<rect x="${xs}" y="${top}" width="${inner}" height="${Math.max(0, bot - top)}" fill="${color(si)}"/>`;
          })
          .join('');
      }
      const w = inner / spec.series.length;
      return spec.series
        .map((s, si) => {
          const v = s.values[i] ?? 0;
          return `<rect x="${xs + si * w}" y="${Math.min(y(0), y(v))}" width="${Math.max(1, w - 2)}" height="${Math.abs(y(v) - y(0))}" rx="3" fill="${color(spec.series.length === 1 ? i : si)}"/>`;
        })
        .join('');
    })
    .join('');
  const xl = labelIndices(n, 14).map((i) => `<text x="${P.left + i * band + band / 2}" y="${H - 8}" font-size="10" text-anchor="middle" fill="${C.textMuted}">${esc((spec.categories[i] ?? '').slice(0, 14))}</text>`).join('');
  const legend = spec.series.length > 1 ? spec.series.map((s, i) => `<span class="lg"><i style="background:${color(i)}"></i>${esc(s.name)}</span>`).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${grid}${bars}${xl}</svg><div class="legend">${legend}</div>`;
}

/* ------------------------------ HTML pieces ------------------------------ */

const tableHtml = (t: TableSpec, maxRows: number) => {
  const rows = t.rows.slice(0, maxRows);
  const head = t.columns.map((c) => `<th>${esc(c.label)}</th>`).join('');
  const body = rows
    .map((r) => `<tr>${t.columns.map((c) => `<td>${esc(typeof r[c.key] === 'number' || c.format === 'date' || c.format === 'monthYear' ? formatValue(r[c.key] as number | string, c.format, { digits: c.digits }) : String(r[c.key] ?? ''))}</td>`).join('')}</tr>`)
    .join('');
  const more = t.rows.length > rows.length ? `<p class="muted">Showing ${rows.length.toLocaleString('en-US')} of ${t.rows.length.toLocaleString('en-US')} rows. Export CSV for the complete table.</p>` : '';
  return `<h3>${esc(t.title)}</h3><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${more}`;
};

const STYLES = `
  @page { margin: 18mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, "Segoe UI", Helvetica, Arial, sans-serif; color: ${C.text}; font-size: 11px; line-height: 1.45; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid ${C.primary}; padding-bottom: 8px; margin-bottom: 14px; }
  .brand { color: ${C.primary}; font-weight: 700; font-size: 14px; }
  h1 { font-size: 20px; margin: 0 0 2px; }
  h2 { font-size: 14px; margin: 18px 0 6px; color: ${C.primaryPressed}; }
  h3 { font-size: 12px; margin: 14px 0 6px; }
  .muted { color: ${C.textMuted}; }
  .hero { background: ${C.primary}; color: #fff; border-radius: 10px; padding: 14px 16px; margin: 8px 0 12px; }
  .hero .label { opacity: .85; font-size: 11px; } .hero .value { font-size: 26px; font-weight: 700; } .hero .cap { opacity: .9; font-size: 10px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .m { border: 1px solid ${C.border}; border-radius: 8px; padding: 8px 10px; } .m .l { color: ${C.textMuted}; font-size: 10px; } .m .v { font-weight: 700; font-size: 13px; }
  table.kv, table.data { width: 100%; border-collapse: collapse; }
  table.kv td { padding: 4px 0; border-bottom: 1px solid ${C.border}; } table.kv td:last-child { text-align: right; font-weight: 600; }
  table.kv tr.total td { border-top: 2px solid ${C.text}; font-weight: 700; }
  table.data th { text-align: left; font-size: 9px; text-transform: uppercase; color: ${C.textMuted}; border-bottom: 1.5px solid ${C.borderStrong}; padding: 4px; }
  table.data td { padding: 3px 4px; border-bottom: 1px solid ${C.border}; font-variant-numeric: tabular-nums; font-size: 10px; }
  table.data tr:nth-child(even) td { background: ${C.surfaceAlt}; }
  .box { border-radius: 8px; padding: 8px 12px; margin: 8px 0; } .insight { background: ${C.infoSoft}; } .warn { background: ${C.warningSoft}; }
  .legend { margin: 4px 0 10px; } .lg { margin-right: 14px; font-size: 10px; } .lg i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; }
  .chart { page-break-inside: avoid; margin-bottom: 8px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid ${C.border}; font-size: 9px; color: ${C.textMuted}; }
  .cover { page-break-after: always; display: flex; flex-direction: column; justify-content: center; min-height: 240mm; }
  .cover h1 { font-size: 30px; } .cover .brand { font-size: 18px; margin-bottom: 18px; }
`;

const shell = (title: string, body: string) =>
  `<!DOCTYPE html><html lang="en-US"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>${esc(title)}</title><style>${STYLES}</style></head><body>${body}</body></html>`;

const header = (title: string) => `<header><div><div class="brand">DimeScope</div><h1>${esc(title)}</h1></div><div class="muted">Report date: ${esc(formatDate(todayISO()))}</div></header>`;

const footer = () => `<footer><strong>Disclaimer.</strong> ${esc(APP_DISCLAIMER)} DimeScope is an independent educational calculator and is not a lender, broker, tax preparer, or financial adviser. Generated on-device by DimeScope: Mortgage &amp; Finance.</footer>`;

export interface ReportOptions {
  title: string;
  scenarioName?: string;
  inputs: InputLine[];
  result: CalcResult;
  assumptions: string[];
  /** Enhanced layout: cover page + every chart. */
  enhanced?: boolean;
  maxTableRows?: number;
}

export function buildCalculatorReport(o: ReportOptions): string {
  const r = o.result;
  const inputsHtml = `<h2>Your inputs</h2><table class="kv">${o.inputs.map((i) => `<tr><td>${esc(i.label)}</td><td>${esc(i.value)}</td></tr>`).join('')}</table>`;
  const metrics = r.metrics.length ? `<div class="grid">${r.metrics.map((m) => `<div class="m"><div class="l">${esc(m.label)}</div><div class="v">${esc(metricText(m))}</div></div>`).join('')}</div>` : '';
  const sections = r.sections
    .map(
      (s) =>
        `<h2>${esc(s.title)}</h2><table class="kv">${s.rows.map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(metricText(row))}</td></tr>`).join('')}${s.total ? `<tr class="total"><td>${esc(s.total.label)}</td><td>${esc(metricText(s.total))}</td></tr>` : ''}</table>${s.note ? `<p class="muted">${esc(s.note)}</p>` : ''}`,
    )
    .join('');
  const charts = (o.enhanced ? r.charts : r.charts.slice(0, 2)).map((c) => `<div class="chart"><h3>${esc(c.title)}</h3>${chartToSvg(c)}</div>`).join('');
  const insights = r.insights.length ? `<div class="box insight"><strong>Insights</strong><ul>${r.insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '';
  const warnings = r.warnings.length ? `<div class="box warn"><strong>Keep in mind</strong><ul>${r.warnings.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '';
  const tables = r.tables.map((t) => tableHtml(t, o.maxTableRows ?? 600)).join('');
  const assumptions = `<h2>Assumptions &amp; limitations</h2><ul>${o.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`;
  const cover = o.enhanced
    ? `<section class="cover"><div class="brand">DimeScope: Mortgage &amp; Finance</div><h1>${esc(o.scenarioName ?? o.title)}</h1><p class="muted">${esc(o.title)} · ${esc(formatDate(todayISO()))}</p><div class="hero"><div class="label">${esc(r.primary.label)}</div><div class="value">${esc(metricText(r.primary))}</div></div></section>`
    : '';
  const body = `${cover}${header(o.scenarioName ? `${o.title} — ${o.scenarioName}` : o.title)}
    <div class="hero"><div class="label">${esc(r.primary.label)}</div><div class="value">${esc(metricText(r.primary))}</div>${r.primary.caption ? `<div class="cap">${esc(r.primary.caption)}</div>` : ''}</div>
    ${metrics}${insights}${warnings}${inputsHtml}${sections}${charts}${tables}${assumptions}${footer()}`;
  return shell(o.title, body);
}

export interface ComparisonColumn {
  name: string;
  inputs: InputLine[];
  result: CalcResult;
}

export function buildComparisonReport(title: string, columns: ComparisonColumn[]): string {
  const head = `<tr><th></th>${columns.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>`;
  const labels = Array.from(new Set(columns.flatMap((c) => [c.result.primary.label, ...c.result.metrics.map((m) => m.label)])));
  const metricRows = labels
    .map((label) => {
      const cells = columns.map((c) => {
        const m = c.result.primary.label === label ? c.result.primary : c.result.metrics.find((x) => x.label === label);
        return `<td>${m ? esc(metricText(m)) : '—'}</td>`;
      });
      return `<tr><td><strong>${esc(label)}</strong></td>${cells.join('')}</tr>`;
    })
    .join('');
  const inputLabels = Array.from(new Set(columns.flatMap((c) => c.inputs.map((i) => i.label))));
  const inputRows = inputLabels
    .map((label) => {
      const vals = columns.map((c) => c.inputs.find((i) => i.label === label)?.value ?? '—');
      const differs = new Set(vals).size > 1;
      return `<tr><td>${esc(label)}</td>${vals.map((v) => `<td${differs ? ' style="font-weight:700"' : ''}>${esc(v)}</td>`).join('')}</tr>`;
    })
    .join('');
  const body = `${header(`${title} — scenario comparison`)}
    <h2>Results</h2><table class="data"><thead>${head}</thead><tbody>${metricRows}</tbody></table>
    <h2>Inputs</h2><p class="muted">Inputs that differ between scenarios are shown in bold.</p><table class="data"><thead>${head}</thead><tbody>${inputRows}</tbody></table>
    ${footer()}`;
  return shell(`${title} comparison`, body);
}
