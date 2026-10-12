import type { Db, SqlValue } from '../types';

/**
 * Test-only adapter: implements the repository `Db` interface on Node's built-in
 * `node:sqlite`, so migrations and repositories run against a real SQLite engine in Jest.
 */
export function createNodeSqliteDb(): Db & { close: () => void } {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const plain = <T,>(row: unknown): T => ({ ...(row as object) }) as T;
  return {
    execAsync: async (sql) => {
      db.exec(sql);
    },
    runAsync: async (sql, params: SqlValue[] = []) => {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    getFirstAsync: async <T,>(sql: string, params: SqlValue[] = []) => {
      const row = db.prepare(sql).get(...params);
      return row === undefined ? null : plain<T>(row);
    },
    getAllAsync: async <T,>(sql: string, params: SqlValue[] = []) => db.prepare(sql).all(...params).map((r) => plain<T>(r)),
    withTransactionAsync: async (task) => {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close(),
  };
}
