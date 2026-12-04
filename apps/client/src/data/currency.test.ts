import { test, expect } from 'vitest';
import { changeCurrency } from './currency';
import { migrate } from './migrations';
import { CarRepository } from './repositories/cars';
import { RecordRepository } from './repositories/records';
import { SettingsRepository } from './repositories/settings';
import { openTestDb } from './testDb';

test('switching currency keeps every amount worth the same', async () => {
  const db = await openTestDb();

  await migrate(db);

  const cars = new CarRepository(db);

  const car = await cars.create({ make: 'T', model: 'C', year: 2019, purchase_info: { date: '2020-01-01', price_minor: 1000000 } });

  const records = new RecordRepository(db);

  await records.addExpense(car.id, { date: '2026-01-01', category: 'tolls', amount_minor: 1250 });

  await records.addFuel(car.id, { date: '2026-01-02', volume: { value: 40, unit: 'l' }, price_per_unit_minor: 150, total_price_minor: 6000 });

  await records.addService(car.id, { date: '2026-01-03', service_type: 'brakes', cost_minor: 4999 });

  await changeCurrency(db, 'USD', 'KWD');

  const list = await records.list(car.id);

  expect(list.find((r) => r.kind === 'expense')?.data).toMatchObject({ amount_minor: 12500 });

  expect(list.find((r) => r.kind === 'fuel')?.data).toMatchObject({ price_per_unit_minor: 1500, total_price_minor: 60000 });

  expect(list.find((r) => r.kind === 'service')?.data).toMatchObject({ cost_minor: 49990 });

  expect((await cars.get(car.id))?.profile.purchase_info?.price_minor).toBe(10000000);

  const column = await db.getAllAsync<{ amount_minor: number }>('SELECT amount_minor FROM records ORDER BY date', []);

  expect(column.map((r) => r.amount_minor)).toEqual([12500, 60000, 49990]);

  expect(await new SettingsRepository(db).get('currency', 'USD')).toBe('KWD');

  await changeCurrency(db, 'KWD', 'JPY');

  expect((await records.list(car.id, 'expense'))[0].data).toMatchObject({ amount_minor: 13 });
});

test('a currency with the same decimals only changes the setting', async () => {
  const db = await openTestDb();

  await migrate(db);

  const car = await new CarRepository(db).create({ make: 'T', model: 'C', year: 2019 });

  await new RecordRepository(db).addExpense(car.id, { date: '2026-01-01', category: 'tolls', amount_minor: 1250 });

  await changeCurrency(db, 'USD', 'EUR');

  expect((await new RecordRepository(db).list(car.id))[0].data).toMatchObject({ amount_minor: 1250 });

  expect(await new SettingsRepository(db).get('currency', 'USD')).toBe('EUR');
});
