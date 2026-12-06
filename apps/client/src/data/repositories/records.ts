import {
  chargingLogSchema,
  expenseSchema,
  fuelLogSchema,
  serviceRecordSchema,
  type ChargingLog,
  type Expense,
  type FuelLog,
  type ServiceRecord,
} from '../../domain/schemas';
import { calendarDate } from '../../domain/schemas/common';
import { type Quantity, quantitySchema, units } from '../../domain/units';
import { z } from 'zod';
import { type Db, newId, nowIso, type SqlValue } from '../db';

export type RecordKind = 'service' | 'fuel' | 'charging' | 'expense' | 'reading';

export const readingSchema = z.object({ date: calendarDate, odometer: quantitySchema('length') });

export type Reading = z.infer<typeof readingSchema>;

type DataByKind = { service: ServiceRecord; fuel: FuelLog; charging: ChargingLog; expense: Expense; reading: Reading };

export type StoredRecord<K extends RecordKind = RecordKind> = {
  [P in K]: { id: string; car_id: string; kind: P; date: string; created_at: string; data: DataByKind[P] };
}[K];

type RecordRow = { id: string; car_id: string; kind: RecordKind; date: string; created_at: string; data_json: string };

type OdometerRow = { date: string; odometer_value: number; odometer_unit: string };

export const RECORD_SCHEMAS = {
  service: serviceRecordSchema,
  fuel: fuelLogSchema,
  charging: chargingLogSchema,
  expense: expenseSchema,
  reading: readingSchema,
} as const;

/** The field of each kind's data that holds what was paid, copied to the amount_minor column. */
export const AMOUNT_FIELD = {
  service: 'cost_minor',
  fuel: 'total_price_minor',
  charging: 'total_price_minor',
  expense: 'amount_minor',
  reading: null,
} as const;

type ColumnData = { date: string; odometer?: Quantity; cost_minor?: number; total_price_minor?: number; amount_minor?: number };

/** The query columns (date, odometer value and unit, amount) as data_json says them. */
const columnsOf = (kind: RecordKind, data: object): SqlValue[] => {
  const d = data as ColumnData;

  const field = AMOUNT_FIELD[kind];

  return [d.date, d.odometer?.value ?? null, d.odometer?.unit ?? null, field === null ? null : (d[field] ?? null)];
};

const SELECT = 'SELECT id, car_id, kind, date, created_at, data_json FROM records';

const toRecord = <K extends RecordKind>(row: RecordRow) =>
  ({
    id: row.id,
    car_id: row.car_id,
    kind: row.kind,
    date: row.date,
    created_at: row.created_at,
    data: RECORD_SCHEMAS[row.kind].parse(JSON.parse(row.data_json)),
  }) as StoredRecord<K>;

export const toKm = (row: OdometerRow): number =>
  units.convert(row.odometer_value, 'length', row.odometer_unit, 'km');

export class RecordRepository {
  constructor(private readonly db: Db) {}

  /** Saves a service and links it to the maintenance items it covers, which moves their anchors. */
  async addService(carId: string, input: unknown, coveredItemIds: string[] = []): Promise<string> {
    const data = serviceRecordSchema.parse(input);

    let id = '';

    await this.db.withTransactionAsync(async (tx) => {
      id = await this.insert(tx, carId, 'service', data);

      await this.link(tx, id, coveredItemIds);
    });

    return id;
  }

  async addFuel(carId: string, input: unknown): Promise<string> {
    return this.insert(this.db, carId, 'fuel', fuelLogSchema.parse(input));
  }

  async addCharging(carId: string, input: unknown): Promise<string> {
    return this.insert(this.db, carId, 'charging', chargingLogSchema.parse(input));
  }

  async addExpense(carId: string, input: unknown): Promise<string> {
    return this.insert(this.db, carId, 'expense', expenseSchema.parse(input));
  }

  async addReading(carId: string, input: unknown): Promise<string> {
    return this.insert(this.db, carId, 'reading', readingSchema.parse(input));
  }

  async get(id: string): Promise<StoredRecord | null> {
    const row = await this.db.getFirstAsync<RecordRow>(`${SELECT} WHERE id = ? AND deleted_at IS NULL`, [id]);

    return row === null ? null : toRecord(row);
  }

  /** The maintenance items a service covers. */
  async coveredItemIds(serviceId: string): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ maintenance_item_id: string }>(
      'SELECT maintenance_item_id FROM service_items WHERE service_id = ? AND deleted_at IS NULL',
      [serviceId],
    );

    return rows.map((row) => row.maintenance_item_id);
  }

  /**
   * Rewrites an entry with new data of the same kind. For a service, `coveredItemIds` (when given)
   * replaces the items it covers: links no longer wanted are soft-deleted, new ones added.
   */
  async update(id: string, input: unknown, coveredItemIds?: string[]): Promise<void> {
    const current = await this.get(id);

    if (current === null) {
      throw new Error(`record ${id} not found`);
    }

    const data = RECORD_SCHEMAS[current.kind].parse(input);

    await this.db.withTransactionAsync(async (tx) => {
      const now = nowIso();

      await tx.runAsync(
        `UPDATE records SET date = ?, odometer_value = ?, odometer_unit = ?, amount_minor = ?, data_json = ?, updated_at = ?
         WHERE id = ?`,
        [...columnsOf(current.kind, data), JSON.stringify(data), now, id],
      );

      if (current.kind !== 'service' || coveredItemIds === undefined) {
        return;
      }

      const links = await tx.getAllAsync<{ id: string; maintenance_item_id: string }>(
        'SELECT id, maintenance_item_id FROM service_items WHERE service_id = ? AND deleted_at IS NULL',
        [id],
      );

      const wanted = new Set(coveredItemIds);

      for (const link of links) {
        if (!wanted.has(link.maintenance_item_id)) {
          await tx.runAsync('UPDATE service_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, link.id]);
        }
      }

      const had = new Set(links.map((link) => link.maintenance_item_id));

      await this.link(tx, id, [...wanted].filter((itemId) => !had.has(itemId)));
    });
  }

  async list<K extends RecordKind>(carId: string, kind?: K): Promise<StoredRecord<K>[]> {
    const rows = await this.db.getAllAsync<RecordRow>(
      `${SELECT}
       WHERE car_id = ? AND deleted_at IS NULL ${kind ? 'AND kind = ?' : ''}
       ORDER BY date DESC, created_at DESC, rowid DESC`,
      kind ? [carId, kind] : [carId],
    );

    return rows.map((row) => toRecord<K>(row));
  }

  async softDelete(id: string): Promise<void> {
    const now = nowIso();

    await this.db.runAsync('UPDATE records SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
  }

  /** The latest odometer value by date (then by entry order) in km, even if lower than an earlier one. */
  async currentKm(carId: string): Promise<number | null> {
    const row = await this.db.getFirstAsync<OdometerRow>(
      `SELECT date, odometer_value, odometer_unit FROM records
       WHERE car_id = ? AND deleted_at IS NULL AND odometer_value IS NOT NULL
       ORDER BY date DESC, created_at DESC, rowid DESC LIMIT 1`,
      [carId],
    );

    return row === null ? null : toKm(row);
  }

  private async link(db: Db, serviceId: string, itemIds: string[]): Promise<void> {
    const now = nowIso();

    for (const itemId of itemIds) {
      await db.runAsync(
        'INSERT INTO service_items (id, service_id, maintenance_item_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [newId(), serviceId, itemId, now, now],
      );
    }
  }

  private async insert(db: Db, carId: string, kind: RecordKind, data: object): Promise<string> {
    const id = newId();

    const now = nowIso();

    await db.runAsync(
      `INSERT INTO records (id, car_id, kind, date, odometer_value, odometer_unit, amount_minor, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, carId, kind, ...columnsOf(kind, data), JSON.stringify(data), now, now],
    );

    return id;
  }
}
