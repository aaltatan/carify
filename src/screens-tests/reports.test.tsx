import { screen } from '@testing-library/react-native';

import { CarRepository } from '../data/repositories/cars';
import { SettingsRepository } from '../data/repositories/settings';
import { RecordRepository } from '../data/repositories/records';
import { renderWithApp, testDb } from '../test/render';
import { setParams } from '../test/routerMock';
import Reports from '../app/car/[id]/reports';

test('reports show the year total, categories, cost per km and efficiency', async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const records = new RecordRepository(db);

  const year = new Date().getFullYear();

  await records.addFuel(car.id, { date: `${year}-01-01`, volume: { value: 40, unit: 'l' }, odometer: { value: 1000, unit: 'km' }, total_price_minor: 5000 });

  await records.addFuel(car.id, { date: `${year}-01-15`, volume: { value: 40, unit: 'l' }, odometer: { value: 1500, unit: 'km' }, total_price_minor: 5000 });

  await records.addService(car.id, { date: `${year}-02-01`, service_type: 'oil_change', cost_minor: 4000 });

  setParams({ id: car.id });

  await renderWithApp(<Reports />, db);

  expect(await screen.findByText('$140.00')).toBeTruthy();

  expect(screen.getByText('Maintenance')).toBeTruthy();

  expect(screen.getByText('Oil and oil filter')).toBeTruthy();

  expect(screen.getByText('$0.28')).toBeTruthy();

  expect(screen.getByText('12.5 km/L')).toBeTruthy();
});

test('a year without payments says so', async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  setParams({ id: car.id });

  await renderWithApp(<Reports />, db);

  expect(await screen.findByText('No payments recorded for this period')).toBeTruthy();
});

test('cost per distance follows the distance unit', async () => {
  const db = await testDb();

  await new SettingsRepository(db).set('unit.length', 'mi');

  const car = await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const records = new RecordRepository(db);

  const year = new Date().getFullYear();

  await records.addFuel(car.id, { date: `${year}-01-01`, volume: { value: 40, unit: 'l' }, odometer: { value: 1000, unit: 'km' }, total_price_minor: 5000 });

  await records.addFuel(car.id, { date: `${year}-01-15`, volume: { value: 40, unit: 'l' }, odometer: { value: 1500, unit: 'km' }, total_price_minor: 9000 });

  setParams({ id: car.id });

  await renderWithApp(<Reports />, db);

  expect(await screen.findByText('Cost per mi')).toBeTruthy();

  // $140 over 500 km (310.7 mi)
  expect(screen.getByText('$0.45')).toBeTruthy();
});
