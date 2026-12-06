import { today as localDate, nowLocal } from '../../domain/dates';
import type { FuelType } from '../../domain/enums';
import {
  type Anchor,
  anchorFor,
  computeDue,
  DEFAULT_SOON_DAYS,
  DEFAULT_SOON_KM,
  type DueResult,
  kmPerDay,
  type MaintenanceItem,
  maintenanceItemSchema,
} from '../../domain/maintenance/due';
import { presets } from '../../domain/maintenance/presets';
import { type Schedule, scheduleDue, scheduleSchema } from '../../domain/maintenance/schedule';
import { vehicleProfileSchema } from '../../domain/schemas';
import { units } from '../../domain/units';
import { type Db, newId, nowIso } from '../db';
import { toKm } from './records';

export type StoredItem = MaintenanceItem & { created_at: string };

export type DueItem = StoredItem & DueResult;

type ItemRow = Omit<StoredItem, 'enabled' | 'schedule'> & { enabled: number; schedule_json: string | null };

type NewItem = Pick<MaintenanceItem, 'service_type' | 'interval_km' | 'interval_months'> &
  Partial<Pick<MaintenanceItem, 'name' | 'soon_km' | 'soon_days' | 'schedule'>>;

/** A schedule this version can't read (made by a newer one) counts as none, so the list still loads. */
function toSchedule(json: string | null): Schedule | null {
  if (json === null) {
    return null;
  }

  try {
    return scheduleSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

const toJson = (schedule: Schedule | null) => (schedule === null ? null : JSON.stringify(schedule));

const toItem = (row: ItemRow): StoredItem => ({
  id: row.id,
  car_id: row.car_id,
  service_type: row.service_type,
  ...(row.name ? { name: row.name } : {}),
  interval_km: row.interval_km,
  interval_months: row.interval_months,
  soon_km: row.soon_km,
  soon_days: row.soon_days,
  enabled: row.enabled === 1,
  schedule: toSchedule(row.schedule_json),
  done_at: row.done_at,
  created_at: row.created_at,
});

export class MaintenanceRepository {
  constructor(private readonly db: Db) {}

  /** Adds the preset items the car doesn't have yet (a turned-off item counts as had), and says how many. */
  async seed(carId: string, fuel: FuelType, soonKm = DEFAULT_SOON_KM, soonDays = DEFAULT_SOON_DAYS): Promise<number> {
    const had = new Set((await this.list(carId)).map((item) => item.service_type));

    const missing = presets.forFuel(fuel).filter((def) => !had.has(def.service_type));

    for (const def of missing) {
      await this.add(carId, { ...def, soon_km: soonKm, soon_days: soonDays });
    }

    return missing.length;
  }

  async add(carId: string, input: NewItem): Promise<string> {
    const id = newId();

    const item = maintenanceItemSchema.parse({ ...input, id, car_id: carId });

    const now = nowIso();

    const position = await this.db.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM maintenance_items WHERE car_id = ?',
      [carId],
    );

    await this.db.runAsync(
      `INSERT INTO maintenance_items (id, car_id, service_type, name, interval_km, interval_months, soon_km, soon_days, enabled, schedule_json, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        carId,
        item.service_type,
        item.name ?? null,
        item.interval_km,
        item.interval_months,
        item.soon_km,
        item.soon_days,
        item.enabled ? 1 : 0,
        toJson(item.schedule),
        position?.n ?? 0,
        now,
        now,
      ],
    );

    return id;
  }

  async update(id: string, patch: Partial<Omit<MaintenanceItem, 'id' | 'car_id'>>): Promise<void> {
    const current = await this.get(id);

    if (current === null) {
      throw new Error(`maintenance item ${id} not found`);
    }

    const item = maintenanceItemSchema.parse({ ...current, ...patch });

    await this.db.runAsync(
      `UPDATE maintenance_items SET service_type = ?, name = ?, interval_km = ?, interval_months = ?, soon_km = ?, soon_days = ?, enabled = ?, schedule_json = ?, done_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        item.service_type,
        item.name ?? null,
        item.interval_km,
        item.interval_months,
        item.soon_km,
        item.soon_days,
        item.enabled ? 1 : 0,
        toJson(item.schedule),
        item.done_at,
        nowIso(),
        id,
      ],
    );
  }

  /** Confirms a timed reminder: it stops being due until its next time. */
  async markDone(id: string): Promise<void> {
    await this.update(id, { done_at: nowLocal() });
  }

  async get(id: string): Promise<StoredItem | null> {
    const row = await this.db.getFirstAsync<ItemRow>('SELECT * FROM maintenance_items WHERE id = ?', [id]);

    return row === null ? null : toItem(row);
  }

  async list(carId: string): Promise<StoredItem[]> {
    const rows = await this.db.getAllAsync<ItemRow>(
      'SELECT * FROM maintenance_items WHERE car_id = ? AND deleted_at IS NULL ORDER BY position, rowid',
      [carId],
    );

    return rows.map(toItem);
  }

  /** Every enabled item of the car with its due status, overdue first, then soon, then ok. `time` is the local 'HH:mm'. */
  async dueList(carId: string, today: string, time = nowLocal().slice(11)): Promise<DueItem[]> {
    const items = (await this.list(carId)).filter((item) => item.enabled);

    const currentKm = await this.latestKm(carId, 'DESC');

    const firstReading = await this.latestKm(carId, 'ASC');

    const purchase = await this.purchaseAnchor(carId);

    const perDay = kmPerDay(await this.readings(carId), today);

    const result: DueItem[] = [];

    for (const item of items) {
      if (item.schedule !== null) {
        const created = nowLocal(new Date(item.created_at));

        const since = item.done_at !== null && item.done_at > created ? item.done_at : created;

        result.push({ ...item, ...scheduleDue(item.schedule, since, `${today}T${time}`) });

        continue;
      }

      const anchor = anchorFor(
        await this.lastServiceFor(item.id),
        purchase,
        firstReading,
        localDate(new Date(item.created_at)),
        purchase?.used,
      );

      const due: DueResult =
        anchor === null ? { status: 'unknown', dueKm: null, dueDate: null } : computeDue(item, anchor, currentKm?.km ?? null, today, perDay);

      result.push({ ...item, ...due });
    }

    const rank = { overdue: 0, soon: 1, unknown: 2, ok: 3 };

    return result.sort((a, b) => rank[a.status] - rank[b.status]);
  }

  async lastServiceFor(itemId: string): Promise<Anchor | null> {
    const row = await this.db.getFirstAsync<{ date: string; odometer_value: number | null; odometer_unit: string | null }>(
      `SELECT r.date, r.odometer_value, r.odometer_unit FROM service_items s
       JOIN records r ON r.id = s.service_id
       WHERE s.maintenance_item_id = ? AND s.deleted_at IS NULL AND r.deleted_at IS NULL
       ORDER BY r.date DESC, r.created_at DESC, r.rowid DESC LIMIT 1`,
      [itemId],
    );

    if (row === null) {
      return null;
    }

    if (row.odometer_value !== null) {
      return { date: row.date, km: toKm({ date: row.date, odometer_value: row.odometer_value, odometer_unit: row.odometer_unit ?? 'km' }) };
    }

    // Logged without km: take the last reading on or before that day, so km tracking continues.
    const car = await this.db.getFirstAsync<{ car_id: string }>('SELECT car_id FROM maintenance_items WHERE id = ?', [itemId]);

    const before = await this.db.getFirstAsync<{ date: string; odometer_value: number; odometer_unit: string }>(
      `SELECT date, odometer_value, odometer_unit FROM records
       WHERE car_id = ? AND deleted_at IS NULL AND odometer_value IS NOT NULL AND date <= ?
       ORDER BY date DESC, created_at DESC, rowid DESC LIMIT 1`,
      [car?.car_id ?? '', row.date],
    );

    return { date: row.date, km: before === null ? null : toKm(before) };
  }

  /** The services that covered this item, newest first, with their km and cost. */
  async historyFor(itemId: string): Promise<{ id: string; date: string; km: number | null; cost_minor: number | null }[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      date: string;
      odometer_value: number | null;
      odometer_unit: string | null;
      amount_minor: number | null;
    }>(
      `SELECT r.id, r.date, r.odometer_value, r.odometer_unit, r.amount_minor FROM service_items s
       JOIN records r ON r.id = s.service_id
       WHERE s.maintenance_item_id = ? AND s.deleted_at IS NULL AND r.deleted_at IS NULL
       ORDER BY r.date DESC, r.created_at DESC, r.rowid DESC`,
      [itemId],
    );

    return rows.map((row) => ({
      id: row.id,
      date: row.date,
      km:
        row.odometer_value === null
          ? null
          : toKm({ date: row.date, odometer_value: row.odometer_value, odometer_unit: row.odometer_unit ?? 'km' }),
      cost_minor: row.amount_minor,
    }));
  }

  /** Every odometer reading of the car, in km. */
  private async readings(carId: string): Promise<{ date: string; km: number }[]> {
    const rows = await this.db.getAllAsync<{ date: string; odometer_value: number; odometer_unit: string }>(
      'SELECT date, odometer_value, odometer_unit FROM records WHERE car_id = ? AND deleted_at IS NULL AND odometer_value IS NOT NULL',
      [carId],
    );

    return rows.map((row) => ({ date: row.date, km: toKm(row) }));
  }

  /** The car's last (DESC) or first (ASC) odometer reading by date, in km. */
  async latestKm(carId: string, order: 'ASC' | 'DESC'): Promise<Anchor | null> {
    const row = await this.db.getFirstAsync<{ date: string; odometer_value: number; odometer_unit: string }>(
      `SELECT date, odometer_value, odometer_unit FROM records
       WHERE car_id = ? AND deleted_at IS NULL AND odometer_value IS NOT NULL
       ORDER BY date ${order}, created_at ${order}, rowid ${order} LIMIT 1`,
      [carId],
    );

    return row === null ? null : { date: row.date, km: toKm(row) };
  }

  private async purchaseAnchor(carId: string): Promise<(Anchor & { used: boolean }) | null> {
    const row = await this.db.getFirstAsync<{ profile_json: string }>('SELECT profile_json FROM cars WHERE id = ?', [carId]);

    const purchase = row === null ? undefined : vehicleProfileSchema.parse(JSON.parse(row.profile_json)).purchase_info;

    if (purchase === undefined) {
      return null;
    }

    const odometer = purchase.odometer_at_purchase;

    const km = odometer === undefined ? null : units.convert(odometer.value, 'length', odometer.unit, 'km');

    return { date: purchase.date, km, used: purchase.status === 'used' };
  }
}
