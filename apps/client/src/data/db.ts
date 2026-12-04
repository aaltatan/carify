export type SqlValue = string | number | null;

/** The slice of the SQLite database the app uses; a Node adapter implements it in tests. */
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlValue[]): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: SqlValue[]): Promise<T | null>;
  /** Runs `task` in one transaction; use the `tx` it receives, never the outer db. */
  withTransactionAsync(task: (tx: Db) => Promise<void>): Promise<void>;
}

export const newId = (): string => crypto.randomUUID();

export const nowIso = (): string => new Date().toISOString();
