import { z } from 'zod';

import { SERVICE_TYPES } from '../domain/enums';
import { scheduleSchema } from '../domain/maintenance/schedule';
import { isCurrency } from '../domain/money';
import { calendarDate } from '../domain/schemas/common';
import { units } from '../domain/units';
import { vehicleProfileSchema } from '../domain/schemas';
import type { Db, SqlValue } from './db';
import { RECORD_SCHEMAS } from './repositories/records';

export const BACKUP_VERSION = 1;

export class BackupError extends Error {}

const text = z.string();

const optText = z.string().nullable();

const int = z.number().int();

const sync = { created_at: text, updated_at: text, deleted_at: optText };

const jsonOf = (schema: z.ZodType) =>
  z.string().refine((raw) => {
    try {
      return schema.safeParse(JSON.parse(raw)).success;
    } catch {
      return false;
    }
  }, 'invalid embedded json');

type RecordData = { date: string; odometer?: { value: number; unit: string }; cost_minor?: number; total_price_minor?: number; amount_minor?: number };

const AMOUNT_FIELD = { service: 'cost_minor', fuel: 'total_price_minor', charging: 'total_price_minor', expense: 'amount_minor', reading: null } as const;

/** The query columns must say what data_json says, since reports and due dates read the columns. */
const recordRow = z
  .strictObject({
    id: text,
    car_id: text,
    kind: z.enum(['service', 'fuel', 'charging', 'expense', 'reading']),
    date: calendarDate,
    odometer_value: z.number().nonnegative().nullable(),
    odometer_unit: optText,
    amount_minor: z.number().int().nonnegative().nullable(),
    data_json: text,
    ...sync,
  })
  .refine((row) => {
    let data: RecordData;

    try {
      const parsed = RECORD_SCHEMAS[row.kind].safeParse(JSON.parse(row.data_json));

      if (!parsed.success) {
        return false;
      }

      data = parsed.data as RecordData;
    } catch {
      return false;
    }

    const field = AMOUNT_FIELD[row.kind];

    return (
      data.date === row.date &&
      (data.odometer?.value ?? null) === row.odometer_value &&
      (data.odometer?.unit ?? null) === row.odometer_unit &&
      (field === null ? null : (data[field] ?? null)) === row.amount_minor
    );
  }, 'record columns do not match the record data');

const SETTING_VALUES: Record<string, (value: string) => boolean> = {
  language: (v) => v === 'en' || v === 'ar',
  currency: isCurrency,
  'unit.length': (v) => units.has('length', v),
  'unit.volume': (v) => units.has('volume', v),
  'unit.pressure': (v) => units.has('pressure', v),
  'unit.fuel_efficiency': (v) => units.has('fuel_efficiency', v),
  soon_km: (v) => /^\d+$/.test(v),
  soon_days: (v) => /^\d+$/.test(v),
};

const interval = z.number().int().positive().nullable();

// Strict row shapes: a backup is untrusted input and its keys become SQL column names.
const TABLES = {
  cars: {
    key: 'id',
    row: z.strictObject({
      id: text,
      make: text,
      model: text,
      year: int,
      nickname: optText,
      profile_json: jsonOf(vehicleProfileSchema),
      archived_at: optText,
      ...sync,
    }),
  },
  maintenance_items: {
    key: 'id',
    row: z.strictObject({
      id: text,
      car_id: text,
      service_type: z.enum(SERVICE_TYPES),
      name: optText,
      interval_km: interval,
      interval_months: interval,
      soon_km: int.nonnegative(),
      soon_days: int.nonnegative(),
      enabled: z.union([z.literal(0), z.literal(1)]),
      // Optional: backups made before timed reminders don't have them.
      schedule_json: jsonOf(scheduleSchema).nullable().optional(),
      done_at: optText.optional(),
      position: int,
      ...sync,
    })
    .refine(
      (row) => row.interval_km !== null || row.interval_months !== null || (row.schedule_json ?? null) !== null,
      'an item needs an interval or a schedule',
    ),
  },
  records: { key: 'id', row: recordRow },
  service_items: {
    key: 'id',
    row: z.strictObject({ id: text, service_id: text, maintenance_item_id: text, ...sync }),
  },
  settings: {
    key: 'key',
    row: z
      .strictObject({ key: text, value: text, updated_at: text })
      .refine((row) => SETTING_VALUES[row.key]?.(row.value) ?? false, 'unknown setting or value'),
  },
} as const;

type TableName = keyof typeof TABLES;

const TABLE_NAMES = Object.keys(TABLES) as TableName[];

type Row = Record<string, SqlValue>;

export type Backup = { app: 'carify'; version: number; exported_at: string; tables: Record<TableName, Row[]> };

const backupSchema = z.object({
  app: z.literal('carify'),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exported_at: z.string().optional(),
  tables: z.object(Object.fromEntries(TABLE_NAMES.map((name) => [name, z.array(TABLES[name].row).default([])]))),
});

/** Every synced row, soft-deleted ones included, so an import can carry deletions too. */
export async function exportBackup(db: Db): Promise<Backup> {
  const tables = {} as Record<TableName, Row[]>;

  for (const name of TABLE_NAMES) {
    tables[name] = await db.getAllAsync<Row>(`SELECT * FROM ${name} ORDER BY rowid`, []);
  }

  return { app: 'carify', version: BACKUP_VERSION, exported_at: new Date().toISOString(), tables };
}

/** Validates the whole file first, then upserts in one transaction: a row wins only if it is newer. */
export async function importBackup(db: Db, raw: unknown): Promise<{ inserted: number; updated: number }> {
  const parsed = backupSchema.safeParse(raw);

  if (!parsed.success) {
    throw new BackupError(`not a valid Carify backup: ${parsed.error.issues[0]?.message ?? 'unknown error'}`);
  }

  const tables = parsed.data.tables as unknown as Record<TableName, Row[]>;

  let inserted = 0;

  let updated = 0;

  await db.withTransactionAsync(async (tx) => {
    for (const name of TABLE_NAMES) {
      const key = TABLES[name].key;

      for (const row of tables[name]) {
        const existing = await tx.getFirstAsync<{ updated_at: string }>(
          `SELECT updated_at FROM ${name} WHERE ${key} = ?`,
          [row[key]],
        );

        const columns = Object.keys(row);

        if (existing === null) {
          await tx.runAsync(
            `INSERT INTO ${name} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
            columns.map((c) => row[c]),
          );

          inserted++;
        } else if (String(row.updated_at) > existing.updated_at) {
          const sets = columns.filter((c) => c !== key);

          await tx.runAsync(
            `UPDATE ${name} SET ${sets.map((c) => `${c} = ?`).join(', ')} WHERE ${key} = ?`,
            [...sets.map((c) => row[c]), row[key]],
          );

          updated++;
        }
      }
    }
  });

  return { inserted, updated };
}
