import { describe, expect, test } from 'vitest';
import { fallsOn, MAX_UPCOMING, type Schedule, scheduleDue, scheduleSchema } from './schedule';

// 2026-06-07 is a Sunday.
const sundays: Schedule = { unit: 'week', every: 1, from: '2026-06-07', time: '10:00', weekdays: [0] };

describe('fallsOn', () => {
  test('nothing before the start day', () => {
    expect(fallsOn({ unit: 'day', every: 1, from: '2026-06-07', time: '10:00' }, '2026-06-06')).toBe(false);
  });

  test('every 3 days', () => {
    const s: Schedule = { unit: 'day', every: 3, from: '2026-06-07', time: '10:00' };

    expect(['2026-06-07', '2026-06-08', '2026-06-10', '2026-06-13'].map((d) => fallsOn(s, d))).toEqual([true, false, true, true]);
  });

  test('every week on several weekdays', () => {
    const s: Schedule = { ...sundays, weekdays: [0, 3] };

    expect(['2026-06-07', '2026-06-09', '2026-06-10', '2026-06-14'].map((d) => fallsOn(s, d))).toEqual([true, false, true, true]);
  });

  test('every 2 weeks skips the week between, counted from the start week', () => {
    // Starts on a Wednesday: its own week counts, so the Sunday before is not in range and the next is skipped.
    const s: Schedule = { unit: 'week', every: 2, from: '2026-06-10', time: '10:00', weekdays: [0, 3] };

    expect(['2026-06-10', '2026-06-14', '2026-06-17', '2026-06-21', '2026-06-24'].map((d) => fallsOn(s, d))).toEqual([
      true,
      false,
      false,
      true,
      true,
    ]);
  });

  test('every month from the 31st falls on the last day of shorter months', () => {
    const s: Schedule = { unit: 'month', every: 1, from: '2026-01-31', time: '10:00' };

    expect(['2026-02-28', '2026-03-28', '2026-03-31', '2026-04-30'].map((d) => fallsOn(s, d))).toEqual([true, false, true, true]);
  });

  test('every 3 months', () => {
    const s: Schedule = { unit: 'month', every: 3, from: '2026-01-15', time: '10:00' };

    expect(['2026-02-15', '2026-04-15', '2027-01-15'].map((d) => fallsOn(s, d))).toEqual([false, true, true]);
  });
});

describe('scheduleDue', () => {
  const created = '2026-06-05T12:00';

  test('ok before the first reminder, pointing at it', () => {
    expect(scheduleDue(sundays, created, '2026-06-07T09:59')).toMatchObject({ status: 'ok', dueDate: '2026-06-07' });
  });

  test('due from the reminder time until confirmed, days later too', () => {
    expect(scheduleDue(sundays, created, '2026-06-07T10:00')).toMatchObject({ status: 'overdue', dueDate: '2026-06-07' });

    expect(scheduleDue(sundays, created, '2026-06-10T08:00')).toMatchObject({ status: 'overdue', dueDate: '2026-06-07' });
  });

  test('Done clears it until the next reminder', () => {
    const done = '2026-06-07T10:05';

    expect(scheduleDue(sundays, done, '2026-06-13T23:00')).toMatchObject({ status: 'ok', dueDate: '2026-06-14' });

    expect(scheduleDue(sundays, done, '2026-06-14T10:00')).toMatchObject({ status: 'overdue', dueDate: '2026-06-14' });
  });

  test('a reminder before the item was created is not pending', () => {
    expect(scheduleDue({ ...sundays, from: '2026-01-04' }, created, '2026-06-06T12:00').status).toBe('ok');
  });

  test('upcoming holds the next reminder times, capped', () => {
    expect(scheduleDue(sundays, created, '2026-06-07T10:00').upcoming.slice(0, 2)).toEqual(['2026-06-14T10:00', '2026-06-21T10:00']);

    const daily = scheduleDue({ unit: 'day', every: 1, from: '2026-06-07', time: '08:00' }, created, '2026-06-07T07:00');

    expect(daily.upcoming).toHaveLength(MAX_UPCOMING);

    expect(daily.upcoming[0]).toBe('2026-06-07T08:00');
  });

  test('the next day is found past the scheduling horizon', () => {
    const yearly: Schedule = { unit: 'month', every: 12, from: '2026-01-15', time: '10:00' };

    expect(scheduleDue(yearly, '2026-01-15T10:01', '2026-02-01T00:00')).toMatchObject({ dueDate: '2027-01-15', upcoming: [] });
  });
});

test('a weekly schedule needs a weekday', () => {
  expect(scheduleSchema.safeParse({ unit: 'week', every: 1, from: '2026-06-07', time: '10:00' }).success).toBe(false);

  expect(scheduleSchema.safeParse({ unit: 'day', every: 1, from: '2026-06-07', time: '25:00' }).success).toBe(false);
});
