import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';

import { type InputLine, formatMetric } from '@/calculators/describe';
import type { CalcResult } from '@/calculators/types';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toast';
import { keyValueCsv, tableToCsv } from '@/services/exports/csv';
import { APP_DISCLAIMER, buildCalculatorReport } from '@/services/exports/report';
import { useAdsState } from '@/services/ads/adService';
import { ExportError, exportCsv, exportPdf, watchAdBeforeExport } from '@/services/exports/share';

export interface ExportPayload {
  title: string;
  scenarioName?: string;
  inputs: InputLine[];
  result: CalcResult;
  assumptions: string[];
}

export function shareSummaryText(p: ExportPayload): string {
  const lines = [
    `${p.title}${p.scenarioName ? ` — ${p.scenarioName}` : ''}`,
    `${p.result.primary.label}: ${formatMetric(p.result.primary)}`,
    ...p.result.metrics.map((m) => `${m.label}: ${formatMetric(m)}`),
    '',
    'Inputs:',
    ...p.inputs.map((i) => `• ${i.label}: ${i.value}`),
    '',
    APP_DISCLAIMER,
    'Calculated with DimeScope: Mortgage & Finance.',
  ];
  return lines.join('\n');
}

export function ExportMenu({ visible, onClose, payload }: { visible: boolean; onClose: () => void; payload: ExportPayload | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const adsOn = useAdsState((s) => s.status === 'ready' && s.canRequestAds);

  const run = useCallback(
    async (key: string, task: () => Promise<void>) => {
      setBusy(key);
      try {
        await task();
        onClose();
      } catch (e) {
        toast(e instanceof ExportError ? e.message : 'Export failed. Please try again.', 'error');
      } finally {
        setBusy(null);
      }
    },
    [onClose],
  );

  if (!payload) return null;
  const tables = payload.result.tables;
  return (
    <Dialog visible={visible} onClose={onClose} title="Export & share" actions={<Button label="Close" variant="ghost" compact onPress={onClose} />}>
      {adsOn ? (
        <AppText variant="caption" color="muted">
          Each export starts with a short ad.
        </AppText>
      ) : null}
      <View style={{ marginHorizontal: -16 }}>
        <ListRow
          icon="fileText"
          title="PDF report"
          subtitle="Inputs, results, breakdown, charts, schedule, and assumptions"
          onPress={() => run('pdf', () => exportPdf(buildCalculatorReport(payload), `${payload.title}-report`))}
          right={busy === 'pdf' ? <AppText color="muted">…</AppText> : undefined}
        />
        <ListRow
          icon="sparkles"
          title="Enhanced PDF report"
          subtitle="Cover page and every chart"
          onPress={() => run('enhanced', () => exportPdf(buildCalculatorReport({ ...payload, enhanced: true }), `${payload.title}-report`))}
          right={busy === 'enhanced' ? <AppText color="muted">…</AppText> : undefined}
        />
        {tables.map((t) => (
          <ListRow key={t.id} icon="spreadsheet" title={`CSV: ${t.title}`} subtitle={`${t.rows.length.toLocaleString('en-US')} rows`} onPress={() => run(t.id, () => exportCsv(tableToCsv(t), `${payload.title}-${t.title}`))} />
        ))}
        <ListRow
          icon="spreadsheet"
          title="CSV: summary"
          subtitle="Inputs and key results"
          onPress={() =>
            run('csv-summary', () =>
              exportCsv(
                keyValueCsv([
                  ...payload.inputs.map((i) => [i.label, i.value] as [string, unknown]),
                  [payload.result.primary.label, payload.result.primary.value],
                  ...payload.result.metrics.map((m) => [m.label, m.value] as [string, unknown]),
                ]),
                `${payload.title}-summary`,
              ),
            )
          }
        />
        <ListRow
          icon="share"
          title="Share summary as text"
          onPress={() =>
            run('text', async () => {
              await watchAdBeforeExport('share-text');
              await Share.share({ message: shareSummaryText(payload) });
            })
          }
        />
      </View>
      <AppText variant="caption" color="muted">
        Files are created on your device and shared only where you choose.
      </AppText>
    </Dialog>
  );
}
