import { render, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { PaperProvider } from 'react-native-paper';

import { CarRepository } from '../data/repositories/cars';
import { RecordRepository } from '../data/repositories/records';
import { AppProvider, useApp } from '../providers/AppProvider';
import { testDb } from '../test/render';

// No initI18n before rendering: this is how the real app starts.
function Probe() {
  const { notifications } = useApp();

  notifications.reconcile('2026-06-01T08:00');

  return null;
}

test('the app starts translations itself, and notifications are translated', async () => {
  const warn = jest.spyOn(console, 'warn');

  const db = await testDb();

  const car = await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2010,
    purchase_info: { date: '2015-01-01', price_minor: 0, odometer_at_purchase: { value: 0, unit: 'km' } },
  });

  await new RecordRepository(db).addReading(car.id, { date: '2025-01-01', odometer: { value: 250000, unit: 'km' } });

  await render(
    <PaperProvider>
      <AppProvider db={db}>
        <Probe />
      </AppProvider>
    </PaperProvider>,
  );

  const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

  await waitFor(() => expect(schedule).toHaveBeenCalled());

  const titles = schedule.mock.calls.map(([request]) => request.content.title as string);

  expect(titles.filter((title) => title.startsWith('notifications.'))).toEqual([]);

  expect(warn.mock.calls.filter((args) => JSON.stringify(args).includes('NO_I18NEXT_INSTANCE'))).toEqual([]);

  warn.mockRestore();
});
