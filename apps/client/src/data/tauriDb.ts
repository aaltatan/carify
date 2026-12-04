import Database from '@tauri-apps/plugin-sql';
import { error as logError } from '@tauri-apps/plugin-log';

import type { Db, SqlValue } from './db';
import { serial } from './serial';

// The sql plugin can fail quietly, so every failure is logged (console + log file) and rethrown.
function fail(e: unknown, sql: string): never {
  const message = `SQL failed: ${String(e)} | ${sql}`;

  console.error(message);

  void logError(message);

  throw e instanceof Error ? e : new Error(String(e));
}

async function logged<T>(sql: string, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (e) {
    return fail(e, sql);
  }
}

/** Opens the app database behind the Db interface, with real transactions. */
export async function openTauriDb(): Promise<Db> {
  const sqlite = await Database.load('sqlite:carify.db');

  // Merge can deliver children before their parents, and v1 never relied on cascades.
  await sqlite.execute('PRAGMA foreign_keys = OFF', []);

  // The sql plugin hands each call to a connection pool. Because every call goes through this one
  // queue, only one statement is ever in flight, so the pool never opens a second connection and
  // BEGIN, the task's statements and COMMIT all share the same one.
  const queue = serial();

  const raw: Db = {
    execAsync: (sql) => logged(sql, async () => void (await sqlite.execute(sql, []))),
    runAsync: (sql, params: SqlValue[]) =>
      logged(sql, async () => ({ changes: (await sqlite.execute(sql, params)).rowsAffected })),
    getAllAsync: <T>(sql: string, params: SqlValue[]) => logged(sql, () => sqlite.select<T[]>(sql, params)),
    getFirstAsync: <T>(sql: string, params: SqlValue[]) =>
      logged(sql, async () => (await sqlite.select<T[]>(sql, params))[0] ?? null),
    withTransactionAsync: () => Promise.reject(new Error('nested transactions are not supported')),
  };

  return {
    execAsync: (sql) => queue(() => raw.execAsync(sql)),
    runAsync: (sql, params) => queue(() => raw.runAsync(sql, params)),
    getAllAsync: <T>(sql: string, params: SqlValue[]) => queue(() => raw.getAllAsync<T>(sql, params)),
    getFirstAsync: <T>(sql: string, params: SqlValue[]) => queue(() => raw.getFirstAsync<T>(sql, params)),
    // The task holds the queue for its whole run; its `tx` is `raw`, which bypasses the queue.
    withTransactionAsync: (task) =>
      queue(async () => {
        await raw.execAsync('BEGIN');

        try {
          await task(raw);

          await raw.execAsync('COMMIT');
        } catch (e) {
          await raw.execAsync('ROLLBACK').catch(() => undefined);

          throw e;
        }
      }),
  };
}
