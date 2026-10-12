import { openDatabaseAsync } from 'expo-sqlite';

import { migrate } from './migrations';
import type { Db, SqlValue } from './types';

export const DATABASE_NAME = 'dimescope.db';

let dbPromise: Promise<Db> | null = null;
let override: Db | null = null;

async function open(): Promise<Db> {
  const native = await openDatabaseAsync(DATABASE_NAME);
  await native.execAsync('PRAGMA journal_mode = WAL;');
  const db: Db = {
    execAsync: (sql) => native.execAsync(sql),
    runAsync: async (sql, params: SqlValue[] = []) => {
      const r = await native.runAsync(sql, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    getFirstAsync: <T,>(sql: string, params: SqlValue[] = []) => native.getFirstAsync<T>(sql, params),
    getAllAsync: <T,>(sql: string, params: SqlValue[] = []) => native.getAllAsync<T>(sql, params),
    withTransactionAsync: (task) => native.withTransactionAsync(task),
  };
  await migrate(db);
  return db;
}

/** Lazily opens the on-device database and applies migrations exactly once. */
export function getDb(): Promise<Db> {
  if (override) return Promise.resolve(override);
  if (!dbPromise) {
    dbPromise = open().catch((error: unknown) => {
      dbPromise = null; // allow a retry on the next call
      throw error;
    });
  }
  return dbPromise;
}

/** Test hook: route repositories to an alternate database. */
export function setDbForTesting(db: Db | null): void {
  override = db;
}
