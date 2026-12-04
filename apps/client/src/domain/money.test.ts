import { test, expect } from 'vitest';
import { currencyDecimals, formatMoney, fromMinor, toMinor } from './money';

test('minor units follow the currency decimals', () => {
  expect(toMinor(12.345, 'USD')).toBe(1235);

  expect(toMinor(12.345, 'JOD')).toBe(12345);

  expect(toMinor(1200, 'JPY')).toBe(1200);
});

test('fromMinor reverses toMinor', () => {
  expect(fromMinor(1235, 'USD')).toBe(12.35);

  expect(fromMinor(12345, 'JOD')).toBe(12.345);
});

test('float drift does not leak into minor units', () => {
  expect(toMinor(0.1 + 0.2, 'USD')).toBe(30);

  expect(toMinor(1.005, 'USD')).toBe(101);
});

test('currency decimals', () => {
  expect(currencyDecimals('USD')).toBe(2);

  expect(currencyDecimals('JPY')).toBe(0);
});

test('formatMoney uses the locale', () => {
  expect(formatMoney(123456, 'USD', 'en')).toBe('$1,234.56');
});
