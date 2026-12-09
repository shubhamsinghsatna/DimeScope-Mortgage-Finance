import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { showRewardedAd } from '@/services/ads/fullScreenAds';
import { track } from '@/services/analytics/analytics';

/**
 * Local export & sharing. Files are written to the app's cache directory and handed
 * to the system share sheet — DimeScope never uploads them.
 */

const safeFileName = (name: string) =>
  name
    .replace(/[^a-z0-9-_ ]/gi, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'DimeScope';

const stamp = () => new Date().toISOString().slice(0, 10);

export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportError';
  }
}

/**
 * Every PDF and CSV export plays a rewarded ad first. Closing the ad early cancels the
 * export; when no ad can be shown, the export goes ahead. Backups are never gated.
 */
export async function watchAdBeforeExport(placement: string): Promise<void> {
  if ((await showRewardedAd(placement)) === 'dismissed') {
    throw new ExportError('Watch the whole ad to finish the export.');
  }
}

async function share(uri: string, mimeType: string, dialogTitle: string, uti?: string) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new ExportError('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI: uti });
}

export async function exportPdf(html: string, baseName: string): Promise<void> {
  await watchAdBeforeExport('export-pdf');
  try {
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    // Give the generated file a meaningful name before sharing.
    const source = new File(uri);
    const target = new File(Paths.cache, `${safeFileName(baseName)}-${stamp()}.pdf`);
    await source.move(target, { overwrite: true });
    await share(target.uri, 'application/pdf', 'Share PDF report', 'com.adobe.pdf');
    track({ name: 'export_completed', params: { format: 'pdf' } });
  } catch (e) {
    if (e instanceof ExportError) throw e;
    throw new ExportError('The PDF could not be created. Please try again.');
  }
}

export async function exportTextFile(contents: string, baseName: string, extension: 'csv' | 'json', mimeType: string): Promise<void> {
  try {
    const file = new File(Paths.cache, `${safeFileName(baseName)}-${stamp()}.${extension}`);
    if (file.exists) file.delete();
    file.create();
    // Prepend a UTF-8 BOM to CSV so spreadsheet apps detect the encoding.
    file.write(extension === 'csv' ? `﻿${contents}` : contents);
    await share(file.uri, mimeType, extension === 'csv' ? 'Share CSV' : 'Save backup', extension === 'csv' ? 'public.comma-separated-values-text' : 'public.json');
  } catch (e) {
    if (e instanceof ExportError) throw e;
    throw new ExportError('The file could not be created. Please try again.');
  }
}

export async function exportCsv(csv: string, baseName: string): Promise<void> {
  await watchAdBeforeExport('export-csv');
  await exportTextFile(csv, baseName, 'csv', 'text/csv');
  track({ name: 'export_completed', params: { format: 'csv' } });
}

/** Let the user pick a backup file; returns its text or null if cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (picked.canceled) return null;
  const file = picked.result;
  if (file.size !== null && file.size > 25 * 1024 * 1024) throw new ExportError('That file is too large to be a DimeScope backup.');
  return file.text();
}
