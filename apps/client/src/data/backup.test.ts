import { describe, test, expect, beforeEach } from 'vitest';
import { BackupError, exportBackup, importBackup } from './backup';
import type { Db } from './db';
import { migrate } from './migrations';
import { CarRepository } from './repositories/cars';
import { MaintenanceRepository } from './repositories/maintenance';
import { RecordRepository } from './repositories/records';
import { SettingsRepository } from './repositories/settings';
import { openTestDb } from './testDb';

const fresh = async () => {
  const db = await openTestDb();

  await migrate(db);

  return db;
};

const counts = async (db: Db) =>
  Object.fromEntries(
    await Promise.all(
      ['cars', 'maintenance_items', 'records', 'service_items', 'settings'].map(async (t) => [
        t,
        (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`, []))!.n,
      ]),
    ),
  );

let source: Db;

beforeEach(async () => {
  source = await fresh();

  const car = await new CarRepository(source).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const records = new RecordRepository(source);

  await records.addReading(car.id, { date: '2026-01-01', odometer: { value: 1000, unit: 'km' } });

  const gone = await records.addExpense(car.id, { date: '2026-01-02', category: 'tolls', amount_minor: 100 });

  await records.softDelete(gone);

  await new SettingsRepository(source).set('currency', 'JOD');
});

test('export then import into an empty db reproduces every row', async () => {
  const backup = await exportBackup(source);

  expect(backup).toMatchObject({ app: 'carify', version: 1 });

  const target = await fresh();

  await importBackup(target, JSON.parse(JSON.stringify(backup)));

  expect(await counts(target)).toEqual(await counts(source));

  expect(await exportBackup(target)).toEqual({ ...backup, exported_at: expect.any(String) });
});

test('re-importing the same file changes nothing', async () => {
  const backup = await exportBackup(source);

  expect(await importBackup(source, backup)).toEqual({ inserted: 0, updated: 0 });
});

test('the newer updated_at wins, an older one loses', async () => {
  const backup = await exportBackup(source);

  const car = backup.tables.cars[0];

  const newer = { ...car, nickname: 'Newer', updated_at: '2999-01-01T00:00:00.000Z' };

  expect(await importBackup(source, { ...backup, tables: { ...backup.tables, cars: [newer] } })).toEqual({
    inserted: 0,
    updated: 1,
  });

  const older = { ...car, nickname: 'Older', updated_at: '2000-01-01T00:00:00.000Z' };

  await importBackup(source, { ...backup, tables: { ...backup.tables, cars: [older] } });

  expect((await new CarRepository(source).get(car.id as string))?.profile.make).toBe('Toyota');

  const row = await source.getFirstAsync<{ nickname: string }>('SELECT nickname FROM cars', []);

  expect(row?.nickname).toBe('Newer');
});

test('a future backup version is rejected and nothing changes', async () => {
  const backup = await exportBackup(source);

  const target = await fresh();

  await expect(importBackup(target, { ...backup, version: 2 })).rejects.toThrow(BackupError);

  expect(await counts(target)).toEqual({ cars: 0, maintenance_items: 0, records: 0, service_items: 0, settings: 0 });
});

test('a file from another app is rejected', async () => {
  await expect(importBackup(source, { app: 'other', version: 1, tables: {} })).rejects.toThrow(BackupError);

  await expect(importBackup(source, 'not json at all')).rejects.toThrow(BackupError);
});

test('one bad row in the middle rejects the whole file', async () => {
  const backup = await exportBackup(source);

  const target = await fresh();

  const records = [...backup.tables.records];

  records.splice(1, 0, { ...records[0], id: 'x', data_json: '{"date":"not a date"}' });

  await expect(importBackup(target, { ...backup, tables: { ...backup.tables, records } })).rejects.toThrow(BackupError);

  expect((await counts(target)).cars).toBe(0);
});

test('unknown columns in a row are rejected', async () => {
  const backup = await exportBackup(source);

  const cars = [{ ...backup.tables.cars[0], 'evil); DROP TABLE cars; --': 1 }];

  await expect(importBackup(await fresh(), { ...backup, tables: { ...backup.tables, cars } })).rejects.toThrow(
    BackupError,
  );
});

describe('rows that would crash the app later are rejected', () => {
  const tamper = async (table: 'records' | 'maintenance_items' | 'settings', change: (row: Record<string, unknown>) => object) => {
    const backup = await exportBackup(source);

    const rows = backup.tables[table].map((row, i) => (i === 0 ? change(row) : row));

    return importBackup(await fresh(), { ...backup, tables: { ...backup.tables, [table]: rows } });
  };

  test('a record date that is not a date', async () => {
    await expect(tamper('records', (r) => ({ ...r, date: 'x' }))).rejects.toThrow(BackupError);
  });

  test('an odometer unit from another family', async () => {
    await expect(tamper('records', (r) => ({ ...r, odometer_unit: 'V' }))).rejects.toThrow(BackupError);
  });

  test('record columns that disagree with the record data', async () => {
    await expect(tamper('records', (r) => ({ ...r, odometer_value: 999999 }))).rejects.toThrow(BackupError);
  });

  test('a maintenance item with no interval', async () => {
    await expect(tamper('maintenance_items', (r) => ({ ...r, interval_km: null, interval_months: null }))).rejects.toThrow(
      BackupError,
    );
  });

  test('a negative interval', async () => {
    await expect(tamper('maintenance_items', (r) => ({ ...r, interval_km: -5 }))).rejects.toThrow(BackupError);
  });

  test('an unknown currency', async () => {
    await expect(tamper('settings', (r) => ({ ...r, value: 'xx' }))).rejects.toThrow(BackupError);
  });

  test('an unknown setting', async () => {
    await expect(tamper('settings', (r) => ({ ...r, key: 'evil' }))).rejects.toThrow(BackupError);
  });
});

test('imports the v1 fixture', async () => {
  const fixture = (await import('./fixtures/v1-backup.json')).default;

  const target = await fresh();

  await importBackup(target, fixture);

  const found = await counts(target);

  for (const [table, rows] of Object.entries(fixture.tables)) {
    expect(found[table], table).toBe(rows.length);
  }

  expect(fixture.tables.service_items.length).toBeGreaterThan(0);

  const deleted = fixture.tables.records.filter((r) => r.deleted_at !== null);

  expect(deleted).toHaveLength(1);

  const row = await target.getFirstAsync<{ deleted_at: string }>('SELECT deleted_at FROM records WHERE id = ?', [deleted[0].id]);

  expect(row?.deleted_at).toBe(deleted[0].deleted_at);
});

test('a timed reminder and its last Done survive export and import', async () => {
  const maintenance = new MaintenanceRepository(source);

  const [car] = await new CarRepository(source).list();

  const id = await maintenance.add(car.id, {
    service_type: 'other',
    interval_km: null,
    interval_months: null,
    schedule: { unit: 'week', every: 1, from: '2026-06-07', time: '10:00', weekdays: [0, 3] },
  });

  await maintenance.markDone(id);

  const target = await fresh();

  await importBackup(target, JSON.parse(JSON.stringify(await exportBackup(source))));

  expect(await new MaintenanceRepository(target).get(id)).toEqual(await maintenance.get(id));
});

test('a backup with a broken schedule is refused', async () => {
  const backup = await exportBackup(source);

  backup.tables.maintenance_items[0].schedule_json = '{"unit":"week","every":1}';

  await expect(importBackup(await fresh(), backup)).rejects.toThrow(BackupError);
});
