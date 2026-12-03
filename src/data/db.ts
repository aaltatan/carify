import { randomUUID } from 'expo-crypto';

export type SqlValue = string | number | null;

/** The slice of expo-sqlite's SQLiteDatabase the app uses; a Node adapter implements it in tests. */
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlValue[]): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: SqlValue[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export const newId = (): string => randomUUID();

export const nowIso = (): string => new Date().toISOString();
