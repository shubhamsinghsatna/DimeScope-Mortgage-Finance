import type { TableSpec } from '@/calculators/types';

/**
 * RFC 4180 CSV. Raw numbers are written unformatted (no "$" or commas) so the file
 * is machine-readable; dates stay ISO-8601. Cells that could be interpreted as
 * spreadsheet formulas are prefixed with an apostrophe (CSV-injection defense).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'number' ? (Number.isFinite(value) ? String(Math.round(value * 1e6) / 1e6) : '') : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsvRow = (cells: unknown[]): string => cells.map(escapeCsvCell).join(',');

export function tableToCsv(table: TableSpec): string {
  const header = toCsvRow(table.columns.map((c) => c.label));
  const rows = table.rows.map((r) => toCsvRow(table.columns.map((c) => r[c.key])));
  return [header, ...rows].join('\r\n');
}

export function keyValueCsv(rows: [string, unknown][]): string {
  return [toCsvRow(['Item', 'Value']), ...rows.map(([k, v]) => toCsvRow([k, v]))].join('\r\n');
}
