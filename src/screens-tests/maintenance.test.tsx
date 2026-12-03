import { fireEvent, screen } from '@testing-library/react-native';

import { CarRepository } from '../data/repositories/cars';
import { renderWithApp, testDb } from '../test/render';
import { setParams } from '../test/routerMock';
import Maintenance from '../app/car/[id]/maintenance';

test('an interval of 0 months is reported as not valid, not as missing', async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  setParams({ id: car.id });

  await renderWithApp(<Maintenance />, db);

  const months = (await screen.findAllByLabelText('Every (months)')).at(-1)!;

  await fireEvent.changeText(months, '0');

  await fireEvent.press(screen.getByText('Add'));

  expect(await screen.findByText('Not valid')).toBeTruthy();

  expect(screen.queryByText('Set km, months, or both')).toBeNull();
});
