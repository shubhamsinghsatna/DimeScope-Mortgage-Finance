/**
 * Pure chart geometry shared by the on-screen SVG charts and the PDF export,
 * so both render identical shapes from the same calculation data.
 */

export interface Point {
  x: number;
  y: number;
}

/** "Nice" axis ticks (1, 2, 2.5, 5 × 10^n) covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) {
    if (min === 0) return [0, 1];
    const pad = Math.abs(min) * 0.1;
    return niceTicks(min - pad, max + pad, count);
  }
  const span = max - min;
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return ticks;
}

export const scaleLinear = (domain: [number, number], range: [number, number]) => {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v: number) => r0 + (v - d0) * k;
};

export const linePath = (points: Point[]): string => points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

export const areaPath = (points: Point[], baselineY: number): string => {
  if (points.length === 0) return '';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${linePath(points)} L${last.x.toFixed(2)},${baselineY.toFixed(2)} L${first.x.toFixed(2)},${baselineY.toFixed(2)} Z`;
};

const polar = (cx: number, cy: number, r: number, angle: number): Point => ({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });

/** Donut slice paths. Angles start at 12 o'clock and run clockwise. */
export function donutPaths(values: number[], cx: number, cy: number, outer: number, inner: number): { path: string; fraction: number }[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  if (total <= 0) return [];
  let angle = -Math.PI / 2;
  return values.map((v) => {
    const fraction = Math.max(0, v) / total;
    if (fraction <= 0) return { path: '', fraction };
    // A full circle cannot be drawn with one arc; nudge it just under 360°.
    const sweep = Math.min(fraction * Math.PI * 2, Math.PI * 2 - 1e-4);
    const a0 = angle;
    const a1 = angle + sweep;
    angle += fraction * Math.PI * 2;
    const large = sweep > Math.PI ? 1 : 0;
    const p0 = polar(cx, cy, outer, a0);
    const p1 = polar(cx, cy, outer, a1);
    const p2 = polar(cx, cy, inner, a1);
    const p3 = polar(cx, cy, inner, a0);
    const path = [
      `M${p0.x.toFixed(2)},${p0.y.toFixed(2)}`,
      `A${outer},${outer} 0 ${large} 1 ${p1.x.toFixed(2)},${p1.y.toFixed(2)}`,
      `L${p2.x.toFixed(2)},${p2.y.toFixed(2)}`,
      `A${inner},${inner} 0 ${large} 0 ${p3.x.toFixed(2)},${p3.y.toFixed(2)}`,
      'Z',
    ].join(' ');
    return { path, fraction };
  });
}

/** Indices of x labels to show so they don't overlap. */
export function labelIndices(count: number, maxLabels: number): number[] {
  if (count <= maxLabels) return Array.from({ length: count }, (_, i) => i);
  const step = Math.ceil((count - 1) / (maxLabels - 1));
  const out: number[] = [];
  for (let i = 0; i < count; i += step) out.push(i);
  if (out[out.length - 1] !== count - 1) out.push(count - 1);
  return out;
}

/** Value domain covering every series value (always including 0 for bars). */
export function valueDomain(series: number[][], includeZero = true): [number, number] {
  let min = includeZero ? 0 : Number.POSITIVE_INFINITY;
  let max = includeZero ? 0 : Number.NEGATIVE_INFINITY;
  for (const s of series) for (const v of s) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  return [min, max];
}
