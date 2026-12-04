import { test, expect } from 'vitest';
import { parseLocaleNumber } from './numbers';

test('arabic-indic digits with thousands separator', () => {
  expect(parseLocaleNumber('١٢٬٥٠٠')).toBe(12500);
});

test('arabic decimal separator', () => {
  expect(parseLocaleNumber('١٢٫٥')).toBe(12.5);
});

test('persian digits', () => {
  expect(parseLocaleNumber('۱۲')).toBe(12);
});

test('latin with thousands and decimal', () => {
  expect(parseLocaleNumber('12,500.5')).toBe(12500.5);
});

test('comma as decimal when there is no dot', () => {
  expect(parseLocaleNumber('12,5')).toBe(12.5);
});

test('whitespace is trimmed', () => {
  expect(parseLocaleNumber(' 42 ')).toBe(42);
});

test('empty and invalid input give null', () => {
  expect(parseLocaleNumber('')).toBeNull();

  expect(parseLocaleNumber('abc')).toBeNull();

  expect(parseLocaleNumber('1.2.3')).toBeNull();
});

test('a comma before exactly three digits is a thousands mark', () => {
  expect(parseLocaleNumber('12,500')).toBe(12500);
});

test('the arabic comma works like a latin comma', () => {
  expect(parseLocaleNumber('١،٥')).toBe(1.5);

  expect(parseLocaleNumber('12،500')).toBe(12500);
});
