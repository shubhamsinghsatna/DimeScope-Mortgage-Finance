import { newId } from '@/utils/id';

import { getDb } from '../client';
import { type SqlValue, nowIso } from '../types';

export interface SavedCalculation {
  id: string;
  calculatorId: string;
  name: string;
  schemaVersion: number;
  inputs: Record<string, unknown>;
  assumptions: string[];
  /** Key results captured at save time (label → raw value + format) for lists and comparisons. */
  resultSnapshot: ResultSnapshot;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ResultSnapshot {
  primary?: { label: string; value: number | string; format: string };
  metrics?: { label: string; value: number | string; format: string }[];
}

interface Row {
  id: string;
  calculator_id: string;
  name: string;
  schema_version: number;
  serialized_inputs: string;
  serialized_assumptions: string;
  result_snapshot: string;
  is_pinned: number;
  created_at: string;
  updated_at: string;
}

const safeParse = <T,>(json: string, fallback: T): T => {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
};

const fromRow = (r: Row): SavedCalculation => ({
  id: r.id,
  calculatorId: r.calculator_id,
  name: r.name,
  schemaVersion: r.schema_version,
  inputs: safeParse(r.serialized_inputs, {}),
  assumptions: safeParse(r.serialized_assumptions, []),
  resultSnapshot: safeParse(r.result_snapshot, {}),
  isPinned: r.is_pinned === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export interface NewSavedCalculation {
  calculatorId: string;
  name: string;
  schemaVersion: number;
  inputs: Record<string, unknown>;
  assumptions: string[];
  resultSnapshot: ResultSnapshot;
}

export const MAX_NAME_LENGTH = 80;
const cleanName = (name: string) => name.trim().slice(0, MAX_NAME_LENGTH) || 'Untitled scenario';

export async function createSaved(input: NewSavedCalculation): Promise<SavedCalculation> {
  const db = await getDb();
  const now = nowIso();
  const id = newId();
  await db.runAsync(
    `INSERT INTO saved_calculations (id, calculator_id, name, schema_version, serialized_inputs, serialized_assumptions, result_snapshot, is_pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, input.calculatorId, cleanName(input.name), input.schemaVersion, JSON.stringify(input.inputs), JSON.stringify(input.assumptions), JSON.stringify(input.resultSnapshot), now, now],
  );
  return (await getSaved(id))!;
}

export async function getSaved(id: string): Promise<SavedCalculation | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<Row>('SELECT * FROM saved_calculations WHERE id = ?', [id]);
  return row ? fromRow(row) : null;
}

export interface ListOptions {
  calculatorId?: string;
  search?: string;
  pinnedOnly?: boolean;
  limit?: number;
  offset?: number;
}

export async function listSaved(options: ListOptions = {}): Promise<SavedCalculation[]> {
  const db = await getDb();
  const where: string[] = [];
  const params: SqlValue[] = [];
  if (options.calculatorId) {
    where.push('calculator_id = ?');
    params.push(options.calculatorId);
  }
  if (options.pinnedOnly) where.push('is_pinned = 1');
  if (options.search && options.search.trim()) {
    where.push("name LIKE ? ESCAPE '\\'");
    params.push(`%${options.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  }
  params.push(options.limit ?? 500, options.offset ?? 0);
  const rows = await db.getAllAsync<Row>(
    `SELECT * FROM saved_calculations ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY is_pinned DESC, updated_at DESC LIMIT ? OFFSET ?`,
    params,
  );
  return rows.map(fromRow);
}

export async function countSaved(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM saved_calculations');
  return row?.n ?? 0;
}

export async function updateSaved(
  id: string,
  patch: Partial<Pick<SavedCalculation, 'name' | 'inputs' | 'assumptions' | 'resultSnapshot' | 'schemaVersion'>>,
): Promise<SavedCalculation | null> {
  const db = await getDb();
  const sets: string[] = [];
  const params: SqlValue[] = [];
  if (patch.name !== undefined) {
    sets.push('name = ?');
    params.push(cleanName(patch.name));
  }
  if (patch.inputs !== undefined) {
    sets.push('serialized_inputs = ?');
    params.push(JSON.stringify(patch.inputs));
  }
  if (patch.assumptions !== undefined) {
    sets.push('serialized_assumptions = ?');
    params.push(JSON.stringify(patch.assumptions));
  }
  if (patch.resultSnapshot !== undefined) {
    sets.push('result_snapshot = ?');
    params.push(JSON.stringify(patch.resultSnapshot));
  }
  if (patch.schemaVersion !== undefined) {
    sets.push('schema_version = ?');
    params.push(patch.schemaVersion);
  }
  if (sets.length === 0) return getSaved(id);
  sets.push('updated_at = ?');
  params.push(nowIso(), id);
  await db.runAsync(`UPDATE saved_calculations SET ${sets.join(', ')} WHERE id = ?`, params);
  return getSaved(id);
}

export async function setPinned(id: string, pinned: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE saved_calculations SET is_pinned = ? WHERE id = ?', [pinned ? 1 : 0, id]);
}

export async function duplicateSaved(id: string): Promise<SavedCalculation | null> {
  const original = await getSaved(id);
  if (!original) return null;
  return createSaved({
    calculatorId: original.calculatorId,
    name: `${original.name} (copy)`.slice(0, MAX_NAME_LENGTH),
    schemaVersion: original.schemaVersion,
    inputs: original.inputs,
    assumptions: original.assumptions,
    resultSnapshot: original.resultSnapshot,
  });
}

export async function deleteSaved(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM saved_calculations WHERE id = ?', [id]);
}
