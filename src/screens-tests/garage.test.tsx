import { fireEvent, screen } from '@testing-library/react-native';

import { CarRepository } from '../data/repositories/cars';
import { RecordRepository } from '../data/repositories/records';
import { renderWithApp, testDb } from '../test/render';
import { router } from '../test/routerMock';
import Garage from '../app/index';

test('the garage lists every car with its due count', async () => {
  const db = await testDb();

  const cars = new CarRepository(db);

  const old = await cars.create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2010,
    nickname: 'Old faithful',
    purchase_info: { date: '2015-01-01', price_minor: 0, odometer_at_purchase: { value: 0, unit: 'km' } },
  });

  await new RecordRepository(db).addReading(old.id, { date: '2026-01-01', odometer: { value: 250000, unit: 'km' } });

  await cars.create({ make: 'Kia', model: 'Picanto', year: 2026 });

  await renderWithApp(<Garage />, db);

  expect(await screen.findByText('Old faithful')).toBeTruthy();

  expect(screen.getByText('Kia Picanto')).toBeTruthy();

  expect(screen.getByText('14 items due')).toBeTruthy();

  await fireEvent.press(screen.getByText('Old faithful'));

  expect(router.push).toHaveBeenCalledWith(`/car/${old.id}`);
});

test('an empty garage invites the first car', async () => {
  await renderWithApp(<Garage />, await testDb());

  expect(await screen.findByText(/No cars yet/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Add car'));

  expect(router.push).toHaveBeenCalledWith('/car/new');
});
