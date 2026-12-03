/** @jest-environment node */
import { BackupError, exportBackup, importBackup } from './backup';
import type { Db } from './db';
import { migrate } from './migrations';
import { CarRepository } from './repositories/cars';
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
