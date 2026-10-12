import { memo, useMemo, useState } from 'react';
import { type LayoutChangeEvent, type GestureResponderEvent, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { BarChartSpec, ChartSpec, DonutChartSpec, LineChartSpec } from '@/calculators/types';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { formatCompactCurrency, formatPercent, type ValueFormat } from '@/domain/formatting/format';
import { useFormat } from '@/hooks/useFormat';
import { useTheme } from '@/theme/ThemeProvider';

import { areaPath, donutPaths, labelIndices, linePath, niceTicks, scaleLinear, valueDomain } from './geometry';

const axisLabel = (v: number, format: ValueFormat) => (format.startsWith('currency') ? formatCompactCurrency(v) : format === 'percent' ? formatPercent(v, { digits: 0 }) : Math.abs(v) >= 1000 ? formatCompactCurrency(v).replace('$', '') : String(Math.round(v * 100) / 100));

function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  const { spacing } = useTheme();
  if (items.length <= 1) return null;
  return (
    <View style={[styles.legend, { gap: spacing.md }]}>
      {items.map((it) => (
        <View key={it.label} style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: it.color, opacity: it.dashed ? 0.6 : 1 }]} />
          <AppText variant="caption" color="secondary">
            {it.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/* -------------------------------- Donut -------------------------------- */

function DonutChart({ spec }: { spec: DonutChartSpec }) {
  const { colors, spacing } = useTheme();
  const fmt = useFormat();
  const size = 168;
  const total = spec.slices.reduce((s, x) => s + x.value, 0);
  const arcs = useMemo(() => donutPaths(spec.slices.map((s) => s.value), size / 2, size / 2, size / 2, size / 2 - 26), [spec.slices]);
  return (
    <View style={[styles.donutRow, { gap: spacing.lg }]}>
      <View>
        <Svg width={size} height={size}>
          {arcs.map((a, i) => (a.path ? <Path key={i} d={a.path} fill={colors.chart[i % colors.chart.length]} /> : null))}
        </Svg>
        {spec.centerValue ? (
          <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
            <AppText variant="subheading">{fmt(spec.centerValue.value, spec.centerValue.format)}</AppText>
            {spec.centerLabel ? (
              <AppText variant="caption" color="muted">
                {spec.centerLabel}
              </AppText>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={[styles.flex, { gap: spacing.sm, minWidth: 140 }]}>
        {spec.slices.map((s, i) => (
          <View key={s.label} style={styles.legendRow}>
            <View style={[styles.swatch, { backgroundColor: colors.chart[i % colors.chart.length] }]} />
            <AppText variant="caption" color="secondary" style={styles.flex} numberOfLines={2}>
              {s.label}
            </AppText>
            <View style={styles.right}>
              <AppText variant="label">{fmt(s.value, spec.format)}</AppText>
              <AppText variant="micro" color="muted">
                {total > 0 ? formatPercent((s.value / total) * 100, { digits: 0 }) : '—'}
              </AppText>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/* ---------------------------- Line & bar (XY) --------------------------- */

const PAD = { top: 12, right: 12, bottom: 28, left: 52 };
const HEIGHT = 220;

function useWidth() {
  const [width, setWidth] = useState(0);
  return { width, onLayout: (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width)) };
}

function Inspector({ label, rows }: { label: string; rows: { name: string; value: string; color: string }[] }) {
  const { colors, radius, spacing } = useTheme();
  return (
    <View style={[styles.inspector, { backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, padding: spacing.sm, gap: 2 }]} accessibilityLiveRegion="polite">
      <AppText variant="micro" color="muted">
        {label}
      </AppText>
      {rows.map((r) => (
        <View key={r.name} style={styles.legendRow}>
          <View style={[styles.swatch, { backgroundColor: r.color }]} />
          <AppText variant="caption" style={styles.flex}>
            {r.name}
          </AppText>
          <AppText variant="label">{r.value}</AppText>
        </View>
      ))}
    </View>
  );
}

function LineChart({ spec }: { spec: LineChartSpec }) {
  const { colors } = useTheme();
  const fmt = useFormat();
  const { width, onLayout } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const n = spec.xLabels.length;
  const geo = useMemo(() => {
    if (width <= 0 || n === 0) return null;
    const [dMin, dMax] = valueDomain(spec.series.map((s) => s.values), spec.area || spec.format.startsWith('currency'));
    const ticks = niceTicks(dMin, dMax, 4);
    const y = scaleLinear([ticks[0]!, ticks[ticks.length - 1]!], [HEIGHT - PAD.bottom, PAD.top]);
    const x = scaleLinear([0, Math.max(1, n - 1)], [PAD.left, width - PAD.right]);
    const lines = spec.series.map((s) => s.values.map((v, i) => ({ x: x(i), y: y(Number.isFinite(v) ? v : 0) })));
    return { ticks, x, y, lines };
  }, [width, n, spec]);

  const onTouch = (e: GestureResponderEvent) => {
    if (!geo || n === 0) return;
    const lx = e.nativeEvent.locationX;
    const idx = Math.round(((lx - PAD.left) / Math.max(1, width - PAD.left - PAD.right)) * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, idx)));
  };

  return (
    <View onLayout={onLayout}>
      {active !== null ? (
        <Inspector
          label={`${spec.xTitle ? `${spec.xTitle} ` : ''}${spec.xLabels[active]}`}
          rows={spec.series.map((s, i) => ({ name: s.name, value: fmt(s.values[active] ?? 0, spec.format), color: colors.chart[i % colors.chart.length]! }))}
        />
      ) : null}
      {geo ? (
        <Pressable onPressIn={onTouch} onPress={onTouch} onLongPress={() => setActive(null)} accessibilityRole="image" accessibilityHint="Tap to inspect values">
          <Svg width={width} height={HEIGHT}>
            {geo.ticks.map((t) => (
              <G key={t}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={geo.y(t)} y2={geo.y(t)} stroke={colors.chartGrid} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={geo.y(t) + 4} fontSize={10} fill={colors.textMuted} textAnchor="end">
                  {axisLabel(t, spec.format)}
                </SvgText>
              </G>
            ))}
            {labelIndices(n, Math.max(2, Math.floor(width / 56))).map((i) => (
              <SvgText key={i} x={geo.x(i)} y={HEIGHT - 8} fontSize={10} fill={colors.textMuted} textAnchor="middle">
                {spec.xLabels[i]}
              </SvgText>
            ))}
            {spec.area && geo.lines[0] ? <Path d={areaPath(geo.lines[0], geo.y(Math.max(geo.ticks[0]!, 0)))} fill={colors.chart[0]} opacity={0.14} /> : null}
            {geo.lines.map((pts, i) => (
              <Path key={i} d={linePath(pts)} stroke={colors.chart[i % colors.chart.length]} strokeWidth={2.5} fill="none" strokeDasharray={spec.series[i]?.dashed ? '6,4' : undefined} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {active !== null ? <Line x1={geo.x(active)} x2={geo.x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke={colors.textMuted} strokeWidth={1} strokeDasharray="3,3" /> : null}
          </Svg>
        </Pressable>
      ) : (
        <View style={{ height: HEIGHT }} />
      )}
      <Legend items={spec.series.map((s, i) => ({ label: s.name, color: colors.chart[i % colors.chart.length]!, dashed: s.dashed }))} />
    </View>
  );
}

function BarChart({ spec }: { spec: BarChartSpec }) {
  const { colors, spacing } = useTheme();
  const fmt = useFormat();
  const { width, onLayout } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const n = spec.categories.length;

  if (spec.horizontal) {
    const max = Math.max(1, ...spec.series.flatMap((s) => s.values));
    return (
      <View style={{ gap: spacing.md }}>
        {spec.categories.map((c, i) => (
          <View key={c} style={{ gap: 4 }}>
            <View style={styles.legendRow}>
              <AppText variant="caption" color="secondary" style={styles.flex}>
                {c}
              </AppText>
              <AppText variant="label">{fmt(spec.series[0]?.values[i] ?? 0, spec.format)}</AppText>
            </View>
            <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
              <View style={[styles.fill, { width: `${Math.max(2, ((spec.series[0]?.values[i] ?? 0) / max) * 100)}%`, backgroundColor: colors.chart[i % colors.chart.length] }]} />
            </View>
          </View>
        ))}
      </View>
    );
  }

  const geo = (() => {
    if (width <= 0 || n === 0) return null;
    const totals = spec.stacked ? spec.categories.map((_, i) => spec.series.reduce((s, ser) => s + Math.max(0, ser.values[i] ?? 0), 0)) : [];
    const negatives = spec.series.flatMap((s) => s.values).filter((v) => v < 0);
    const [dMin, dMax] = spec.stacked ? [Math.min(0, ...negatives), Math.max(0, ...totals)] : valueDomain(spec.series.map((s) => s.values), true);
    const ticks = niceTicks(dMin, dMax, 4);
    const y = scaleLinear([ticks[0]!, ticks[ticks.length - 1]!], [HEIGHT - PAD.bottom, PAD.top]);
    const band = (width - PAD.left - PAD.right) / n;
    return { ticks, y, band };
  })();

  return (
    <View onLayout={onLayout}>
      {active !== null ? (
        <Inspector label={spec.categories[active] ?? ''} rows={spec.series.map((s, i) => ({ name: s.name, value: fmt(s.values[active] ?? 0, spec.format), color: colors.chart[i % colors.chart.length]! }))} />
      ) : null}
      {geo ? (
        <Pressable
          onPress={(e) => setActive(Math.max(0, Math.min(n - 1, Math.floor((e.nativeEvent.locationX - PAD.left) / geo.band))))}
          accessibilityRole="image"
          accessibilityHint="Tap a bar to inspect values"
        >
          <Svg width={width} height={HEIGHT}>
            {geo.ticks.map((t) => (
              <G key={t}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={geo.y(t)} y2={geo.y(t)} stroke={colors.chartGrid} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={geo.y(t) + 4} fontSize={10} fill={colors.textMuted} textAnchor="end">
                  {axisLabel(t, spec.format)}
                </SvgText>
              </G>
            ))}
            {spec.categories.map((c, i) => {
              const x0 = PAD.left + i * geo.band;
              const inner = geo.band * 0.7;
              const xs = x0 + (geo.band - inner) / 2;
              if (spec.stacked) {
                let acc = 0;
                return (
                  <G key={c} opacity={active === null || active === i ? 1 : 0.45}>
                    {spec.series.map((s, si) => {
                      const v = Math.max(0, s.values[i] ?? 0);
                      const yTop = geo.y(acc + v);
                      const yBot = geo.y(acc);
                      acc += v;
                      return <Rect key={si} x={xs} y={yTop} width={inner} height={Math.max(0, yBot - yTop)} fill={colors.chart[si % colors.chart.length]} />;
                    })}
                  </G>
                );
              }
              const w = inner / spec.series.length;
              return (
                <G key={c} opacity={active === null || active === i ? 1 : 0.45}>
                  {spec.series.map((s, si) => {
                    const v = s.values[i] ?? 0;
                    const y0 = geo.y(0);
                    const y1 = geo.y(v);
                    return <Rect key={si} x={xs + si * w} y={Math.min(y0, y1)} width={Math.max(1, w - 2)} height={Math.abs(y1 - y0)} rx={3} fill={colors.chart[(spec.series.length === 1 ? i : si) % colors.chart.length]} />;
                  })}
                </G>
              );
            })}
            {labelIndices(n, Math.max(2, Math.floor(width / 52))).map((i) => (
              <SvgText key={i} x={PAD.left + i * geo.band + geo.band / 2} y={HEIGHT - 8} fontSize={10} fill={colors.textMuted} textAnchor="middle">
                {(spec.categories[i] ?? '').slice(0, 12)}
              </SvgText>
            ))}
          </Svg>
        </Pressable>
      ) : (
        <View style={{ height: HEIGHT }} />
      )}
      {spec.series.length > 1 ? <Legend items={spec.series.map((s, i) => ({ label: s.name, color: colors.chart[i % colors.chart.length]! }))} /> : null}
    </View>
  );
}

/** Text summary so screen readers get the chart's key values. */
function describe(spec: ChartSpec): string {
  if (spec.kind === 'donut') return `${spec.title}: ${spec.slices.map((s) => `${s.label} ${Math.round(s.value)}`).join(', ')}`;
  if (spec.kind === 'line') {
    return `${spec.title}: ${spec.series.map((s) => `${s.name} from ${Math.round(s.values[0] ?? 0)} to ${Math.round(s.values[s.values.length - 1] ?? 0)}`).join('; ')}`;
  }
  return `${spec.title}: ${spec.categories.map((c, i) => `${c} ${Math.round(spec.series[0]?.values[i] ?? 0)}`).join(', ')}`;
}

export const FinancialChart = memo(function FinancialChart({ spec }: { spec: ChartSpec }) {
  const { spacing } = useTheme();
  const empty = spec.kind === 'donut' ? spec.slices.every((s) => s.value <= 0) : spec.kind === 'line' ? spec.xLabels.length < 2 : spec.categories.length === 0;
  if (empty) return null;
  return (
    <Card style={{ gap: spacing.md }}>
      <AppText variant="subheading" accessibilityRole="header">
        {spec.title}
      </AppText>
      <View accessible accessibilityLabel={describe(spec)}>
        {spec.kind === 'donut' ? <DonutChart spec={spec} /> : spec.kind === 'line' ? <LineChart spec={spec} /> : <BarChart spec={spec} />}
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  donutRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  inspector: { marginBottom: 6 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
});
