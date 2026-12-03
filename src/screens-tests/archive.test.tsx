import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { CarRepository } from '../data/repositories/cars';
import { renderWithApp, testDb } from '../test/render';
import { setParams } from '../test/routerMock';
import Garage from '../app/index';
import CarProfile from '../app/car/[id]/profile';

test('archiving asks first and does nothing on cancel', async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  setParams({ id: car.id });

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    buttons?.find((b) => b.style === 'cancel')?.onPress?.();
  });

  await renderWithApp(<CarProfile />, db);

  await fireEvent.press(await screen.findByText('Archive car'));

  expect(alert).toHaveBeenCalled();

  expect((await new CarRepository(db).get(car.id))?.archived_at).toBeNull();

  alert.mockRestore();
});

test('archived cars can be shown and restored from the garage', async () => {
  const db = await testDb();

  const cars = new CarRepository(db);

  const car = await cars.create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  await cars.archive(car.id);

  await renderWithApp(<Garage />, db);

  await fireEvent.press(await screen.findByText('Archived cars'));

  expect(await screen.findByText('Toyota Corolla')).toBeTruthy();

  await fireEvent.press(screen.getByText('Restore'));

  await waitFor(async () => expect((await cars.get(car.id))?.archived_at).toBeNull());
});
