import { DatabaseSync } from 'node:sqlite';

import type { Db, SqlValue } from './db';

/** In-memory Node SQLite behind the Db interface. Test-only. */
export async function openTestDb(): Promise<Db> {
  const sqlite = new DatabaseSync(':memory:');

  const db: Db = {
    async execAsync(sql: string) {
      sqlite.exec(sql);
    },
    async runAsync(sql: string, params: SqlValue[]) {
      const result = sqlite.prepare(sql).run(...params);

      return { changes: Number(result.changes) };
    },
    async getAllAsync<T>(sql: string, params: SqlValue[]) {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    async getFirstAsync<T>(sql: string, params: SqlValue[]) {
      return (sqlite.prepare(sql).get(...params) ?? null) as T | null;
    },
    async withTransactionAsync(task: (tx: Db) => Promise<void>) {
      sqlite.exec('BEGIN');

      try {
        await task(db);

        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');

        throw error;
      }
    },
  };

  return db;
}
