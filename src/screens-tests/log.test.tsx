import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import type { Db } from '../data/db';
import { CarRepository } from '../data/repositories/cars';
import { MaintenanceRepository } from '../data/repositories/maintenance';
import { RecordRepository } from '../data/repositories/records';
import { today } from '../domain/dates';
import { renderWithApp, testDb } from '../test/render';
import { router, setParams } from '../test/routerMock';
import Log from '../app/car/[id]/log/[kind]';

let db: Db;

let carId: string;

beforeEach(async () => {
  db = await testDb();

  const car = await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2010,
    purchase_info: { date: '2015-01-01', price_minor: 0, odometer_at_purchase: { value: 0, unit: 'km' } },
  });

  carId = car.id;

  await new RecordRepository(db).addReading(carId, { date: '2025-01-01', odometer: { value: 250000, unit: 'km' } });

  (Notifications.cancelAllScheduledNotificationsAsync as jest.Mock).mockClear();

  router.back.mockClear();
});

const oilStatus = async () =>
  (await new MaintenanceRepository(db).dueList(carId, today())).find((i) => i.service_type === 'oil_change')?.status;

test('saving an oil service moves the oil item back to ok', async () => {
  expect(await oilStatus()).toBe('overdue');

  setParams({ id: carId, kind: 'service' });

  await renderWithApp(<Log />, db);

  await fireEvent.changeText(await screen.findByLabelText('Odometer'), '250100');

  await fireEvent.changeText(screen.getByLabelText('Cost (USD)'), '45');

  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(router.back).toHaveBeenCalled());

  expect(await oilStatus()).toBe('ok');

  const [service] = await new RecordRepository(db).list(carId, 'service');

  expect(service.data).toMatchObject({ service_type: 'oil_change', cost_minor: 4500, odometer: { value: 250100, unit: 'km' } });
});

test('a lower km reading warns but still saves', async () => {
  setParams({ id: carId, kind: 'fuel' });

  await renderWithApp(<Log />, db);

  await fireEvent.changeText(await screen.findByLabelText('Odometer'), '١٠٠٠');

  expect(screen.getByText(/lower than the current reading/)).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('Volume'), '40');

  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(router.back).toHaveBeenCalled());

  expect(await new RecordRepository(db).currentKm(carId)).toBe(1000);
});

test('reminders are recomputed once per save', async () => {
  setParams({ id: carId, kind: 'expense' });

  await renderWithApp(<Log />, db);

  await fireEvent.changeText(await screen.findByLabelText('Amount (USD)'), '3');

  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(router.back).toHaveBeenCalled());

  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
});

test('a required field left empty blocks the save', async () => {
  setParams({ id: carId, kind: 'fuel' });

  await renderWithApp(<Log />, db);

  await fireEvent.press(await screen.findByText('Save'));

  expect(screen.getByText('Required')).toBeTruthy();

  expect(router.back).not.toHaveBeenCalled();
});

test('a failure while recomputing reminders does not undo or repeat the save', async () => {
  (Notifications.cancelAllScheduledNotificationsAsync as jest.Mock).mockRejectedValueOnce(new Error('native failure'));

  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  setParams({ id: carId, kind: 'expense' });

  await renderWithApp(<Log />, db);

  await fireEvent.changeText(await screen.findByLabelText('Amount (USD)'), '3');

  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));

  expect(screen.queryByText('Not valid')).toBeNull();

  expect(await new RecordRepository(db).list(carId, 'expense')).toHaveLength(1);

  warn.mockRestore();
});
