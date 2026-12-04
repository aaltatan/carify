import type { FuelType } from '../../domain/enums';
import { type VehicleProfile, vehicleProfileSchema } from '../../domain/schemas';
import { type Db, newId, nowIso } from '../db';
import { MaintenanceRepository } from './maintenance';

export type Car = {
  id: string;
  profile: VehicleProfile;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

type CarRow = { id: string; profile_json: string; archived_at: string | null; created_at: string; updated_at: string };

const toCar = (row: CarRow): Car => ({
  id: row.id,
  profile: vehicleProfileSchema.parse(JSON.parse(row.profile_json)),
  archived_at: row.archived_at,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

export const fuelOf = (profile: VehicleProfile): FuelType => profile.specification?.fuel.type ?? 'gasoline';

export const carName = (profile: VehicleProfile): string =>
  profile.nickname || `${profile.make} ${profile.model}`;

export class CarRepository {
  constructor(private readonly db: Db) {}

  /** Saves the car and seeds its preset maintenance schedule in one transaction. */
  async create(input: unknown, leadTimes: { soonKm?: number; soonDays?: number } = {}): Promise<Car> {
    const profile = vehicleProfileSchema.parse(input);

    const id = newId();

    const now = nowIso();

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        'INSERT INTO cars (id, make, model, year, nickname, profile_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [id, profile.make, profile.model, profile.year, profile.nickname ?? null, JSON.stringify(profile), now, now],
      );

      await new MaintenanceRepository(this.db).seed(id, fuelOf(profile), leadTimes.soonKm, leadTimes.soonDays);
    });

    const saved = await this.get(id);

    if (saved === null) {
      throw new Error(`car ${id} not found`);
    }

    return saved;
  }

  async update(id: string, patch: Partial<VehicleProfile>): Promise<Car> {
    const car = await this.get(id);

    if (car === null) {
      throw new Error(`car ${id} not found`);
    }

    const profile = vehicleProfileSchema.parse({ ...car.profile, ...patch });

    await this.db.runAsync(
      'UPDATE cars SET make = ?, model = ?, year = ?, nickname = ?, profile_json = ?, updated_at = ? WHERE id = ?',
      [profile.make, profile.model, profile.year, profile.nickname ?? null, JSON.stringify(profile), nowIso(), id],
    );

    const saved = await this.get(id);

    if (saved === null) {
      throw new Error(`car ${id} not found`);
    }

    return saved;
  }

  async archive(id: string): Promise<void> {
    const now = nowIso();

    await this.db.runAsync('UPDATE cars SET archived_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
  }

  async unarchive(id: string): Promise<void> {
    await this.db.runAsync('UPDATE cars SET archived_at = NULL, updated_at = ? WHERE id = ?', [nowIso(), id]);
  }

  async get(id: string): Promise<Car | null> {
    const row = await this.db.getFirstAsync<CarRow>('SELECT * FROM cars WHERE id = ? AND deleted_at IS NULL', [id]);

    return row === null ? null : toCar(row);
  }

  async list(options: { includeArchived?: boolean } = {}): Promise<Car[]> {
    const archived = options.includeArchived ? '' : 'AND archived_at IS NULL';

    const rows = await this.db.getAllAsync<CarRow>(
      `SELECT * FROM cars WHERE deleted_at IS NULL ${archived} ORDER BY created_at, rowid`,
      [],
    );

    return rows.map(toCar);
  }
}
