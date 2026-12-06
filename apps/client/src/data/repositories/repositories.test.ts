import { test, expect, beforeEach } from 'vitest';
import { migrate } from '../migrations';
import { openTestDb } from '../testDb';
import { addDays, today as localDate } from '../../domain/dates';
import type { Db } from '../db';
import { CarRepository } from './cars';
import { MaintenanceRepository } from './maintenance';
import { RecordRepository } from './records';
import { SettingsRepository } from './settings';

let db: Db;

let cars: CarRepository;

let records: RecordRepository;

let maintenance: MaintenanceRepository;

beforeEach(async () => {
  db = await openTestDb();

  await migrate(db);

  cars = new CarRepository(db);

  records = new RecordRepository(db);

  maintenance = new MaintenanceRepository(db);
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const km = (value: number, unit = 'km') => ({ value, unit });

test('a gasoline car is seeded with 22 maintenance items', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  expect(car.id).toMatch(UUID);

  expect(await maintenance.list(car.id)).toHaveLength(22);
});

test('seeding again adds only the missing presets', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const [first, second] = await maintenance.list(car.id);

  await maintenance.update(first.id, { enabled: false });

  await db.runAsync('UPDATE maintenance_items SET deleted_at = ? WHERE id = ?', ['2026-01-01T00:00:00.000Z', second.id]);

  expect(await maintenance.seed(car.id, 'gasoline')).toBe(1);

  expect(await maintenance.seed(car.id, 'gasoline')).toBe(0);

  expect(await maintenance.list(car.id)).toHaveLength(22);
});

test('an electric car is seeded with 15 maintenance items', async () => {
  const car = await cars.create({
    make: 'Tesla',
    model: '3',
    year: 2022,
    specification: { color: 'white', body_style: 'sedan', engine: {}, fuel: { type: 'electric' } },
  });

  expect(await maintenance.list(car.id)).toHaveLength(15);
});

test('an invalid car is rejected and nothing is written', async () => {
  await expect(cars.create({ make: '', model: 'X', year: 2019 })).rejects.toThrow();

  expect(await cars.list()).toEqual([]);
});

test('cars can be updated, archived and listed', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  await cars.update(car.id, { nickname: 'Silver' });

  expect((await cars.get(car.id))?.profile.nickname).toBe('Silver');

  await cars.archive(car.id);

  expect((await cars.list()).map((c) => c.id)).toEqual([]);

  expect((await cars.list({ includeArchived: true })).map((c) => c.id)).toEqual([car.id]);
});

test('current km is the latest reading by date, even when it is lower', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  await records.addReading(car.id, { date: '2026-01-01', odometer: km(50000) });

  await records.addExpense(car.id, { date: '2026-02-01', category: 'tolls', amount_minor: 500, odometer: km(51000) });

  expect(await records.currentKm(car.id)).toBe(51000);

  await records.addReading(car.id, { date: '2026-03-01', odometer: km(5100) });

  expect(await records.currentKm(car.id)).toBe(5100);
});

test('readings in miles are returned in km', async () => {
  const car = await cars.create({ make: 'Ford', model: 'F150', year: 2020 });

  await records.addReading(car.id, { date: '2026-01-01', odometer: km(100, 'mi') });

  expect(await records.currentKm(car.id)).toBeCloseTo(160.9344, 4);
});

test('soft-deleted records are excluded', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  await records.addReading(car.id, { date: '2026-01-01', odometer: km(50000) });

  const id = await records.addReading(car.id, { date: '2026-02-01', odometer: km(52000) });

  await records.softDelete(id);

  expect(await records.currentKm(car.id)).toBe(50000);

  expect(await records.list(car.id, 'reading')).toHaveLength(1);
});

test('a service covering two items moves both anchors', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const items = await maintenance.list(car.id);

  const oil = items.find((i) => i.service_type === 'oil_change')!;

  const air = items.find((i) => i.service_type === 'air_filter')!;

  await records.addService(
    car.id,
    { date: '2026-03-01', service_type: 'oil_change', odometer: km(60000), cost_minor: 4500 },
    [oil.id, air.id],
  );

  const due = await maintenance.dueList(car.id, '2026-03-02');

  expect(due.find((i) => i.id === oil.id)).toMatchObject({ status: 'ok', dueKm: 70000, dueDate: '2027-03-01' });

  expect(due.find((i) => i.id === air.id)).toMatchObject({ dueKm: 80000, dueDate: '2028-03-01' });
});

test('items with no service count from the purchase', async () => {
  const car = await cars.create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2019,
    purchase_info: { date: '2025-06-01', price_minor: 1000000, odometer_at_purchase: km(30000) },
  });

  const due = await maintenance.dueList(car.id, '2025-06-02');

  expect(due.find((i) => i.service_type === 'oil_change')).toMatchObject({ dueKm: 40000, dueDate: '2026-06-01' });
});

test('a used car shows unknown until a service is logged, also one from before the purchase', async () => {
  const car = await cars.create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2015,
    purchase_info: { date: '2026-01-01', price_minor: 500000, status: 'used', odometer_at_purchase: km(100000) },
  });

  const status = async (type: string) => (await maintenance.dueList(car.id, '2026-01-02')).find((i) => i.service_type === type);

  expect((await maintenance.dueList(car.id, '2026-01-02')).every((i) => i.status === 'unknown')).toBe(true);

  const items = await maintenance.list(car.id);

  const id = (type: string) => items.find((i) => i.service_type === type)!.id;

  // The full service at purchase covered the oil; the seller changed the timing belt at 80,000 km.
  await records.addService(car.id, { date: '2026-01-01', service_type: 'other', odometer: km(100000) }, [id('oil_change')]);

  await records.addService(car.id, { date: '2024-01-01', service_type: 'timing_belt', odometer: km(80000) }, [id('timing_belt')]);

  expect(await status('oil_change')).toMatchObject({ status: 'ok', dueKm: 110000, dueDate: '2027-01-01' });

  expect(await status('timing_belt')).toMatchObject({ status: 'ok', dueKm: 180000 });

  expect(await status('brakes')).toMatchObject({ status: 'unknown', dueKm: null, dueDate: null });
});

test('maintenance items can be edited and added, and are validated', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const [first] = await maintenance.list(car.id);

  await maintenance.update(first.id, { interval_km: 8000 });

  expect((await maintenance.list(car.id))[0].interval_km).toBe(8000);

  await expect(maintenance.update(first.id, { interval_km: null, interval_months: null })).rejects.toThrow();

  await maintenance.add(car.id, { service_type: 'other', name: 'Chain lube', interval_km: 1000, interval_months: null });

  expect(await maintenance.list(car.id)).toHaveLength(23);
});

test('settings fall back and persist', async () => {
  const settings = new SettingsRepository(db);

  expect(await settings.get('currency', 'USD')).toBe('USD');

  await settings.set('currency', 'JOD');

  expect(await settings.get('currency', 'USD')).toBe('JOD');
});

test('migrate is a no-op the second time', async () => {
  await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  await migrate(db);

  expect(await cars.list()).toHaveLength(1);
});

test('an item lists the services that covered it, newest first', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const [oil] = await maintenance.list(car.id);

  await records.addService(car.id, { date: '2026-01-01', service_type: 'oil_change', odometer: km(50000) }, [oil.id]);

  await records.addService(car.id, { date: '2026-06-01', service_type: 'oil_change', odometer: km(60000), cost_minor: 5000 }, [oil.id]);

  await records.addService(car.id, { date: '2026-07-01', service_type: 'brakes' }, []);

  expect(await maintenance.historyFor(oil.id)).toEqual([
    { id: expect.any(String), date: '2026-06-01', km: 60000, cost_minor: 5000 },
    { id: expect.any(String), date: '2026-01-01', km: 50000, cost_minor: null },
  ]);
});

test('a service logged without km takes its km from the last reading before it', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const oil = (await maintenance.list(car.id)).find((i) => i.service_type === 'oil_change')!;

  await records.addReading(car.id, { date: '2026-01-01', odometer: km(50000) });

  await records.addService(car.id, { date: '2026-01-10', service_type: 'oil_change' }, [oil.id]);

  await records.addReading(car.id, { date: '2026-06-01', odometer: km(65000) });

  const due = (await maintenance.dueList(car.id, '2026-06-02')).find((i) => i.id === oil.id);

  expect(due).toMatchObject({ dueKm: 60000, status: 'overdue' });
});

test('new cars use the lead times from settings', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 }, { soonKm: 500, soonDays: 7 });

  const [first] = await maintenance.list(car.id);

  expect(first).toMatchObject({ soon_km: 500, soon_days: 7 });
});

test('a throwing transaction leaves no rows', async () => {
  await expect(
    db.withTransactionAsync(async (tx) => {
      await tx.runAsync(
        'INSERT INTO cars (id, make, model, year, profile_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ['c1', 'Toyota', 'Corolla', 2019, '{}', 'now', 'now'],
      );

      throw new Error('boom');
    }),
  ).rejects.toThrow('boom');

  expect(await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM cars', [])).toEqual({ n: 0 });
});

test('using the outer db inside a transaction throws', async () => {
  await expect(
    db.withTransactionAsync(async () => {
      await db.getAllAsync('SELECT 1', []);
    }),
  ).rejects.toThrow('outer db used inside a transaction; use tx');
});

test('a timed reminder is due from its time until marked done', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const today = localDate();

  const id = await maintenance.add(car.id, {
    service_type: 'other',
    name: 'Tire pressure',
    interval_km: null,
    interval_months: null,
    schedule: { unit: 'day', every: 1, from: today, time: '23:58' },
  });

  const find = async (time: string) => (await maintenance.dueList(car.id, today, time)).find((item) => item.id === id);

  expect(await find('23:57')).toMatchObject({ status: 'ok', dueDate: today });

  expect(await find('23:59')).toMatchObject({ status: 'overdue', dueDate: today });

  await maintenance.markDone(id);

  expect((await maintenance.get(id))?.done_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/);

  // markDone stamps the real clock; a fixed Done after today's reminder keeps the rest deterministic.
  await maintenance.update(id, { done_at: `${today}T23:59` });

  const tomorrow = addDays(today, 1);

  expect((await maintenance.dueList(car.id, tomorrow, '23:57')).find((item) => item.id === id)?.status).toBe('ok');

  expect((await maintenance.dueList(car.id, tomorrow, '23:59')).find((item) => item.id === id)?.status).toBe('overdue');
});

test('an item needs an interval or a schedule, and a schedule this version cannot read counts as none', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  await expect(maintenance.add(car.id, { service_type: 'other', interval_km: null, interval_months: null })).rejects.toThrow();

  const [first] = await maintenance.list(car.id);

  await db.runAsync('UPDATE maintenance_items SET schedule_json = ? WHERE id = ?', ['{"unit":"year"}', first.id]);

  expect((await maintenance.get(first.id))?.schedule).toBeNull();
});

test('updating a record rewrites its columns and data', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const id = await records.addFuel(car.id, { date: '2026-03-01', volume: { value: 40, unit: 'l' }, total_price_minor: 6000 });

  await records.update(id, { date: '2026-03-02', volume: { value: 42, unit: 'l' }, odometer: km(51000), total_price_minor: 6300 });

  const row = await db.getFirstAsync<{ date: string; odometer_value: number; amount_minor: number }>(
    'SELECT date, odometer_value, amount_minor FROM records WHERE id = ?',
    [id],
  );

  expect(row).toEqual({ date: '2026-03-02', odometer_value: 51000, amount_minor: 6300 });

  expect((await records.get(id))?.data).toMatchObject({ volume: { value: 42 } });

  expect(await records.currentKm(car.id)).toBe(51000);

  await expect(records.update(id, { date: 'not a date' })).rejects.toThrow();
});

test('updating a service changes the items it covers and their due points', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const items = await maintenance.list(car.id);

  const oil = items.find((i) => i.service_type === 'oil_change')!;

  const air = items.find((i) => i.service_type === 'air_filter')!;

  const id = await records.addService(car.id, { date: '2026-01-01', service_type: 'oil_change', odometer: km(10000) }, [oil.id]);

  await records.update(id, { date: '2026-01-01', service_type: 'oil_change', odometer: km(10000) }, [air.id]);

  expect(await records.coveredItemIds(id)).toEqual([air.id]);

  expect(await maintenance.lastServiceFor(oil.id)).toBeNull();

  expect(await maintenance.lastServiceFor(air.id)).toEqual({ date: '2026-01-01', km: 10000 });

  // The unticked link is soft-deleted, never removed.
  const links = await db.getAllAsync<{ deleted_at: string | null }>('SELECT deleted_at FROM service_items WHERE service_id = ?', [id]);

  expect(links).toHaveLength(2);
});

test('a km item gets an estimated date from the readings', async () => {
  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const day = localDate();

  await records.addReading(car.id, { date: addDays(day, -30), odometer: km(10000) });

  await records.addReading(car.id, { date: day, odometer: km(11500) });

  const oil = (await maintenance.dueList(car.id, day)).find((i) => i.service_type === 'oil_change');

  // 50 km a day; the oil item counts from the first reading, so 10,000 km are due at 20,000.
  expect(oil?.dueKm).toBe(20000);

  expect(oil?.estimatedDate).toBe(addDays(day, 170));
});
