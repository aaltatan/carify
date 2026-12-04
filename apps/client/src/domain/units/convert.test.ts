import { test, expect } from 'vitest';
import { convertQuantity, labelKey, units } from '.';

const c = (value: number, family: Parameters<typeof units.convert>[1], from: string, to: string) =>
  units.convert(value, family, from, to);

test('length', () => {
  expect(c(1, 'length', 'in', 'mm')).toBeCloseTo(25.4, 7);
  expect(c(1, 'length', 'mi', 'm')).toBeCloseTo(1609.344, 7);
  expect(c(1, 'length', 'km', 'm')).toBeCloseTo(1000, 7);
  expect(c(1, 'length', 'm', 'cm')).toBeCloseTo(100, 7);
  expect(c(1, 'length', 'cm', 'mm')).toBeCloseTo(10, 7);
  expect(c(1, 'length', 'mi', 'in')).toBeCloseTo(63_360, 7);
  expect(c(1, 'length', 'km', 'in')).toBeCloseTo(39_370.0787, 3);
  expect(c(42, 'length', 'm', 'm')).toBe(42);
});

test('mass', () => {
  expect(c(1, 'mass', 'kg', 'g')).toBeCloseTo(1000, 7);
  expect(c(1, 'mass', 'lb', 'g')).toBeCloseTo(453.59237, 7);
  expect(c(1, 'mass', 'oz', 'g')).toBeCloseTo(28.349523125, 7);
  expect(c(1, 'mass', 'lb', 'oz')).toBeCloseTo(16, 7);
  expect(c(1, 'mass', 'ton', 'kg')).toBeCloseTo(1000, 7);
  expect(c(1, 'mass', 'short_ton', 'lb')).toBeCloseTo(2000, 7);
  expect(c(1, 'mass', 'long_ton', 'lb')).toBeCloseTo(2240, 7);
});

test('volume', () => {
  expect(c(1, 'volume', 'l', 'ml')).toBeCloseTo(1000, 7);
  expect(c(1, 'volume', 'l', 'cc')).toBeCloseTo(1000, 7);
  expect(c(1, 'volume', 'm3', 'l')).toBeCloseTo(1000, 7);
  expect(c(1, 'volume', 'ft3', 'in3')).toBeCloseTo(1728, 7);
  expect(c(1, 'volume', 'in3', 'ml')).toBeCloseTo(16.387064, 7);
  expect(c(1, 'volume', 'gal', 'l')).toBeCloseTo(3.785411784, 7);
  expect(c(1, 'volume', 'gal', 'in3')).toBeCloseTo(231, 7);
  expect(c(1, 'volume', 'uk_gal', 'l')).toBeCloseTo(4.54609, 7);
  expect(c(1, 'volume', 'gal', 'uk_gal')).toBeCloseTo(0.832674185, 8);
});

test('pressure', () => {
  expect(c(1, 'pressure', 'bar', 'psi')).toBeCloseTo(14.5037738, 7);
  expect(c(1, 'pressure', 'psi', 'bar')).toBeCloseTo(0.0689475729, 7);
  expect(c(1, 'pressure', 'psi', 'kPa')).toBeCloseTo(6.894757293, 7);
  expect(c(2.2, 'pressure', 'bar', 'psi')).toBeCloseTo(31.9083, 3);
});

test('speed', () => {
  expect(c(100, 'speed', 'km/h', 'mi/h')).toBeCloseTo(62.1371, 3);
  expect(c(60, 'speed', 'mi/h', 'km/h')).toBeCloseTo(96.56064, 4);
});

test('fuel efficiency', () => {
  expect(c(12, 'fuel_efficiency', 'km/L', 'mi/gal')).toBeCloseTo(28.2257, 3);
  expect(c(30, 'fuel_efficiency', 'mi/gal', 'km/L')).toBeCloseTo(12.7543, 3);
});

test('energy', () => {
  expect(c(1, 'energy', 'kWh', 'MJ')).toBeCloseTo(3.6, 7);
  expect(c(1, 'energy', 'kWh', 'kJ')).toBeCloseTo(3600, 7);
  expect(c(1, 'energy', 'kWh', 'J')).toBeCloseTo(3_600_000, 7);
  expect(c(1, 'energy', 'Wh', 'kWh')).toBeCloseTo(0.001, 7);
});

test('voltage', () => {
  expect(c(12, 'voltage', 'V', 'mV')).toBeCloseTo(12_000, 7);
  expect(c(1, 'voltage', 'kV', 'V')).toBeCloseTo(1000, 7);
});

test('temperature', () => {
  expect(c(0, 'temperature', 'C', 'F')).toBeCloseTo(32, 7);
  expect(c(100, 'temperature', 'C', 'F')).toBeCloseTo(212, 7);
  expect(c(0, 'temperature', 'C', 'K')).toBeCloseTo(273.15, 7);
  expect(c(32, 'temperature', 'F', 'C')).toBeCloseTo(0, 7);
});

test('battery level', () => {
  expect(c(100, 'battery_level', '%', 'V')).toBeCloseTo(12.7, 7);
  expect(c(50, 'battery_level', '%', 'V')).toBeCloseTo(12.32, 7);
  expect(c(12.32, 'battery_level', 'V', '%')).toBeCloseTo(50, 7);
});

test('battery level is clamped to the measurable range', () => {
  expect(c(150, 'battery_level', '%', 'V')).toBeCloseTo(12.7, 7);
  expect(c(10, 'battery_level', 'V', '%')).toBeCloseTo(0, 7);
});

test('convertQuantity keeps value and unit together', () => {
  expect(convertQuantity({ value: 1, unit: 'mi' }, 'length', 'km')).toEqual({
    value: 1.609344,
    unit: 'km',
  });
});

test('labelKey is scoped by family', () => {
  expect(labelKey('voltage', 'V')).toBe('units.voltage.V');
});
