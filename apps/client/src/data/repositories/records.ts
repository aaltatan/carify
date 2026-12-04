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
import { type Db, newId, nowIso } from '../db';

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

export const toKm = (row: OdometerRow): number =>
  units.convert(row.odometer_value, 'length', row.odometer_unit, 'km');

export class RecordRepository {
  constructor(private readonly db: Db) {}

  /** Saves a service and links it to the maintenance items it covers, which moves their anchors. */
  async addService(carId: string, input: unknown, coveredItemIds: string[] = []): Promise<string> {
    const data = serviceRecordSchema.parse(input);

    let id = '';

    await this.db.withTransactionAsync(async (tx) => {
      id = await this.insert(tx, carId, 'service', data, data.odometer, data.cost_minor);

      const now = nowIso();

      for (const itemId of coveredItemIds) {
        await tx.runAsync(
          'INSERT INTO service_items (id, service_id, maintenance_item_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [newId(), id, itemId, now, now],
        );
      }
    });

    return id;
  }

  async addFuel(carId: string, input: unknown): Promise<string> {
    const data = fuelLogSchema.parse(input);

    return this.insert(this.db, carId, 'fuel', data, data.odometer, data.total_price_minor);
  }

  async addCharging(carId: string, input: unknown): Promise<string> {
    const data = chargingLogSchema.parse(input);

    return this.insert(this.db, carId, 'charging', data, data.odometer, data.total_price_minor);
  }

  async addExpense(carId: string, input: unknown): Promise<string> {
    const data = expenseSchema.parse(input);

    return this.insert(this.db, carId, 'expense', data, data.odometer, data.amount_minor);
  }

  async addReading(carId: string, input: unknown): Promise<string> {
    const data = readingSchema.parse(input);

    return this.insert(this.db, carId, 'reading', data, data.odometer, undefined);
  }

  async list<K extends RecordKind>(carId: string, kind?: K): Promise<StoredRecord<K>[]> {
    const rows = await this.db.getAllAsync<RecordRow>(
      `SELECT id, car_id, kind, date, created_at, data_json FROM records
       WHERE car_id = ? AND deleted_at IS NULL ${kind ? 'AND kind = ?' : ''}
       ORDER BY date DESC, created_at DESC, rowid DESC`,
      kind ? [carId, kind] : [carId],
    );

    return rows.map(
      (row) =>
        ({
          id: row.id,
          car_id: row.car_id,
          kind: row.kind,
          date: row.date,
          created_at: row.created_at,
          data: RECORD_SCHEMAS[row.kind].parse(JSON.parse(row.data_json)),
        }) as StoredRecord<K>,
    );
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

  private async insert(
    db: Db,
    carId: string,
    kind: RecordKind,
    data: object,
    odometer: Quantity | undefined,
    amountMinor: number | undefined,
  ): Promise<string> {
    const id = newId();

    const now = nowIso();

    await db.runAsync(
      `INSERT INTO records (id, car_id, kind, date, odometer_value, odometer_unit, amount_minor, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        carId,
        kind,
        (data as { date: string }).date,
        odometer?.value ?? null,
        odometer?.unit ?? null,
        amountMinor ?? null,
        JSON.stringify(data),
        now,
        now,
      ],
    );

    return id;
  }
}
