import { fireEvent, screen } from '@testing-library/react-native';

import { CarRepository } from '../data/repositories/cars';
import { MaintenanceRepository } from '../data/repositories/maintenance';
import { RecordRepository } from '../data/repositories/records';
import { today } from '../domain/dates';
import { renderWithApp, testDb } from '../test/render';
import { router, setParams } from '../test/routerMock';
import CarHome from '../app/car/[id]/index';
import Maintenance from '../app/car/[id]/maintenance';

async function seeded() {
  const db = await testDb();

  const car = await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2010,
    purchase_info: { date: '2015-01-01', price_minor: 0, odometer_at_purchase: { value: 0, unit: 'km' } },
  });

  const records = new RecordRepository(db);

  await records.addReading(car.id, { date: '2025-01-01', odometer: { value: 250000, unit: 'km' } });

  await records.addExpense(car.id, { date: today(), category: 'parking', amount_minor: 1250 });

  setParams({ id: car.id });

  return { db, car };
}

test('car home shows the reading, what is due and this month spending', async () => {
  const { db, car } = await seeded();

  await renderWithApp(<CarHome />, db);

  expect(await screen.findByText('250,000 km')).toBeTruthy();

  expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);

  expect(screen.getByText('Oil and oil filter')).toBeTruthy();

  expect(screen.getByText('$12.50')).toBeTruthy();

  await fireEvent.press(screen.getByText('Fuel'));

  expect(router.push).toHaveBeenCalledWith(`/car/${car.id}/log/fuel`);
});

test('editing an interval on the schedule saves it in km', async () => {
  const { db, car } = await seeded();

  await renderWithApp(<Maintenance />, db);

  await fireEvent.press(await screen.findByText('Oil and oil filter'));

  await fireEvent.changeText(screen.getAllByLabelText('Every (km)')[0], '٨٠٠٠');

  await fireEvent.press(screen.getByText('Save'));

  const oil = (await new MaintenanceRepository(db).list(car.id)).find((i) => i.service_type === 'oil_change');

  expect(oil?.interval_km).toBe(8000);
});
