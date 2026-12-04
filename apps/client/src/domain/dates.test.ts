import { test, expect } from 'vitest';
import { addMonths, daysBetween } from './dates';

test('addMonths clamps to the last day of the month', () => {
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');

  expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
});

test('addMonths crosses the year', () => {
  expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');

  expect(addMonths('2026-01-01', 12)).toBe('2027-01-01');
});

test('daysBetween counts calendar days, negative when b is before a', () => {
  expect(daysBetween('2026-12-10', '2027-01-01')).toBe(22);

  expect(daysBetween('2026-03-01', '2026-02-28')).toBe(-1);
});
