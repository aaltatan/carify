import { invoke } from '@tauri-apps/api/core';
import { error as logError } from '@tauri-apps/plugin-log';

import type { Db, SqlValue } from './db';
import { serial } from './serial';

// The sql layer can fail quietly, so every failure is logged (console + log file) and rethrown.
function fail(e: unknown, sql: string): never {
  const message = `SQL failed: ${String(e)} | ${sql}`;

  console.error(message);

  logError(message).catch(() => undefined);

  throw e instanceof Error ? e : new Error(String(e));
}

async function logged<T>(sql: string, job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (e) {
    return fail(e, sql);
  }
}

/** Opens the app database (one rusqlite connection in Rust, see db.rs) behind the Db interface. */
export async function openTauriDb(): Promise<Db> {
  // A webview reload mid-transaction leaves the Rust connection inside it; this page starts clean.
  await logged('db_reset', () => invoke('db_reset'));

  const select = <T>(sql: string, params: SqlValue[]) => invoke<T[]>('db_select', { sql, params });

  // Rust owns a single connection, so every statement, BEGIN and COMMIT included, runs on that same
  // connection. The queue keeps other callers from interleaving statements into an open transaction.
  const queue = serial();

  const raw: Db = {
    execAsync: (sql) => logged(sql, async () => void (await invoke('db_execute', { sql, params: [] }))),
    runAsync: (sql, params) =>
      logged(sql, async () => ({ changes: await invoke<number>('db_execute', { sql, params }) })),
    getAllAsync: <T>(sql: string, params: SqlValue[]) => logged(sql, () => select<T>(sql, params)),
    getFirstAsync: <T>(sql: string, params: SqlValue[]) =>
      logged(sql, async () => (await select<T>(sql, params))[0] ?? null),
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
