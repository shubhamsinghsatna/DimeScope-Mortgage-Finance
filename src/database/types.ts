/**
 * The subset of the expo-sqlite `SQLiteDatabase` API used by repositories.
 * Keeping repositories on this interface lets the same code run against the
 * native database in the app and an in-memory SQLite database in Jest.
 */
export type SqlValue = string | number | null;

export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlValue[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getFirstAsync<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/** Money is stored as integer cents in tracker tables to avoid binary floating-point drift. */
export const toCentsInt = (dollars: number): number => Math.round(dollars * 100);
export const fromCentsInt = (cents: number): number => cents / 100;

export const nowIso = (): string => new Date().toISOString();
