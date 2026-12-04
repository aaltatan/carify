import { test, expect } from 'vitest';
import {
  DuplicateFamilyError,
  linearFamily,
  quantitySchema,
  UnitNotSupportedError,
  UnitRegistry,
  units,
} from '.';

test('V belongs to two families and is resolved by family', () => {
  expect(units.has('voltage', 'V')).toBe(true);

  expect(units.has('battery_level', 'V')).toBe(true);

  expect(units.convert(1000, 'voltage', 'mV', 'V')).toBeCloseTo(1);

  expect(units.convert(100, 'battery_level', '%', 'V')).toBeCloseTo(12.7);
});

test('duplicate family id is rejected', () => {
  const registry = new UnitRegistry().register(linearFamily('length', 'm', { m: 1 }));

  expect(() => registry.register(linearFamily('length', 'm', { m: 1 }))).toThrow(
    DuplicateFamilyError,
  );
});

test('cross-family and unknown units throw', () => {
  expect(() => units.convert(1, 'length', 'km', 'kg')).toThrow(UnitNotSupportedError);

  expect(() => units.convert(1, 'length', 'parsec', 'km')).toThrow(UnitNotSupportedError);
});

test('every family is registered', () => {
  expect(units.families().sort()).toEqual(
    [
      'battery_level',
      'energy',
      'fuel_efficiency',
      'length',
      'mass',
      'pressure',
      'speed',
      'temperature',
      'voltage',
      'volume',
    ].sort(),
  );
});

test('every conversion of every family is reversible', () => {
  for (const id of units.families()) {
    const family = units.family(id);

    for (const a of family.units) {
      for (const b of family.units) {
        const there = units.convert(12.5, id, a, b);

        expect(units.convert(there, id, b, a)).toBeCloseTo(12.5, 7);
      }
    }
  }
});

test('quantitySchema rejects a unit from another family', () => {
  expect(quantitySchema('length').safeParse({ value: 1, unit: 'kg' }).success).toBe(false);

  expect(quantitySchema('length').safeParse({ value: 1, unit: 'km' }).success).toBe(true);
});

test('UnitNotSupportedError reports its units', () => {
  try {
    units.convert(1, 'length', 'm', 'kg');
  } catch (error) {
    expect(error).toMatchObject({ from: 'm', to: 'kg', family: 'length' });
  }

  expect.assertions(1);
});
