import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { CarRepository } from '../data/repositories/cars';
import { RecordRepository } from '../data/repositories/records';
import { renderWithApp, testDb } from '../test/render';
import { setParams } from '../test/routerMock';
import History from '../app/car/[id]/history';

test('history lists entries and deletes one after confirming', async () => {
  const db = await testDb();

  const car = await new CarRepository(db).create({ make: 'Toyota', model: 'Corolla', year: 2019 });

  const records = new RecordRepository(db);

  await records.addExpense(car.id, { date: '2026-03-01', category: 'tolls', amount_minor: 300 });

  await records.addFuel(car.id, { date: '2026-03-02', volume: { value: 40, unit: 'l' }, total_price_minor: 6000 });

  setParams({ id: car.id });

  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    buttons?.find((b) => b.style === 'destructive')?.onPress?.();
  });

  await renderWithApp(<History />, db);

  expect(await screen.findByText('Tolls')).toBeTruthy();

  expect(screen.getByText('Fuel')).toBeTruthy();

  await fireEvent.press(screen.getAllByLabelText('Delete')[1]);

  expect(alert).toHaveBeenCalled();

  await waitFor(async () => expect(await records.list(car.id)).toHaveLength(1));

  expect((await records.list(car.id))[0].kind).toBe('fuel');
});
