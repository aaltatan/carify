/** @jest-environment node */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { migrate } from '../data/migrations';
import { CarRepository } from '../data/repositories/cars';
import { RecordRepository } from '../data/repositories/records';
import { openTestDb } from '../data/testDb';
import { NotificationService } from './service';

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  setNotificationChannelAsync: jest.fn(async () => null),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
}));

const t = (key: string, options?: Record<string, unknown>) => `${key}${options ? JSON.stringify(options) : ''}`;

const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

beforeEach(() => {
  schedule.mockClear();

  (Notifications.cancelAllScheduledNotificationsAsync as jest.Mock).mockClear();
});

test('an overdue item is shown once, and future points are rescheduled each time', async () => {
  const db = await openTestDb();

  await migrate(db);

  const car = await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2019,
    purchase_info: { date: '2020-01-01', price_minor: 0, odometer_at_purchase: { value: 0, unit: 'km' } },
  });

  await new RecordRepository(db).addReading(car.id, { date: '2026-06-01', odometer: { value: 200000, unit: 'km' } });

  const service = new NotificationService(db, t);

  await service.reconcile('2026-06-01T08:00');

  const shownNow = schedule.mock.calls.filter(([request]) => request.trigger === null);

  expect(shownNow.length).toBeGreaterThan(0);

  expect(shownNow[0][0].content.title).toContain('notifications.overdue_title');

  schedule.mockClear();

  await service.reconcile('2026-06-01T08:00');

  expect(schedule.mock.calls.filter(([request]) => request.trigger === null)).toEqual([]);

  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
});

test('archived cars are not notified', async () => {
  const db = await openTestDb();

  await migrate(db);

  const cars = new CarRepository(db);

  const car = await cars.create({ make: 'Old', model: 'Car', year: 1990, purchase_info: { date: '2000-01-01', price_minor: 0 } });

  await cars.archive(car.id);

  await new NotificationService(db, t).reconcile('2026-06-01T08:00');

  expect(schedule).not.toHaveBeenCalled();
});

test('two reconciles at once show each notice only once', async () => {
  const db = await openTestDb();

  await migrate(db);

  const car = await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2019,
    purchase_info: { date: '2020-01-01', price_minor: 0, odometer_at_purchase: { value: 0, unit: 'km' } },
  });

  await new RecordRepository(db).addReading(car.id, { date: '2026-06-01', odometer: { value: 200000, unit: 'km' } });

  const service = new NotificationService(db, t);

  await Promise.all([service.reconcile('2026-06-01T08:00'), service.reconcile('2026-06-01T08:00')]);

  const keys = schedule.mock.calls.filter(([r]) => r.trigger === null).map(([r]) => r.content.title);

  expect(keys.length).toBe(new Set(keys).size);
});

test('a reminder scheduled for 09:00 survives the app opening at 08:00 that day', async () => {
  const db = await openTestDb();

  await migrate(db);

  await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2019,
    insurance_and_registration: { registration_expiry_date: '2026-07-10' },
  });

  const service = new NotificationService(db, t);

  await service.reconcile('2026-06-09T12:00');

  schedule.mockClear();

  await service.reconcile('2026-06-10T08:00');

  const titles = schedule.mock.calls.map(([r]) => r.content.title);

  expect(titles.some((title) => title.includes('notifications.registration'))).toBe(true);
});

test('on web, where notifications are unsupported, reminders are skipped without errors', async () => {
  const os = Platform.OS;

  Platform.OS = 'web';

  try {
    const db = await openTestDb();

    await migrate(db);

    const service = new NotificationService(db, t);

    await expect(service.setup()).resolves.toBe(false);

    await expect(service.reconcile('2026-06-01T08:00')).resolves.toBeUndefined();

    expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
  } finally {
    Platform.OS = os;
  }
});

test('if the reminder channel cannot be created, reminders still go out on the default channel', async () => {
  (Notifications.setNotificationChannelAsync as jest.Mock).mockRejectedValueOnce(new Error('NullPointerException'));

  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  const db = await openTestDb();

  await migrate(db);

  await new CarRepository(db).create({
    make: 'Toyota',
    model: 'Corolla',
    year: 2019,
    insurance_and_registration: { registration_expiry_date: '2026-09-10' },
  });

  const service = new NotificationService(db, t);

  await expect(service.setup()).resolves.toBe(true);

  await service.reconcile('2026-06-01T08:00');

  const triggers = schedule.mock.calls.map(([r]) => r.trigger).filter(Boolean);

  expect(triggers.length).toBeGreaterThan(0);

  expect(triggers.every((trigger) => trigger.channelId === undefined)).toBe(true);

  warn.mockRestore();
});
