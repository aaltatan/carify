import { DatabaseSync } from 'node:sqlite';

import type { Db, SqlValue } from './db';

/** In-memory Node SQLite behind the Db interface. Test-only. */
export async function openTestDb(): Promise<Db> {
  // Like the app connection (db.rs): merge can deliver children before their parents.
  const sqlite = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });

  const raw: Db = {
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
    async withTransactionAsync() {
      throw new Error('nested transactions are not supported');
    },
  };

  let inTransaction = false;

  // Models the real adapter's queue: while a transaction is open, the outer db must not be used.
  const guarded =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      if (inTransaction) {
        throw new Error('outer db used inside a transaction; use tx');
      }

      return fn(...args);
    };

  const db: Db = {
    execAsync: guarded(raw.execAsync),
    runAsync: guarded(raw.runAsync),
    getAllAsync: guarded(raw.getAllAsync) as Db['getAllAsync'],
    getFirstAsync: guarded(raw.getFirstAsync) as Db['getFirstAsync'],
    async withTransactionAsync(task: (tx: Db) => Promise<void>) {
      if (inTransaction) {
        throw new Error('nested transactions are not supported');
      }

      sqlite.exec('BEGIN');

      inTransaction = true;

      try {
        await task(raw);

        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');

        throw error;
      } finally {
        inTransaction = false;
      }
    },
  };

  return db;
}
