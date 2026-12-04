import { describe, test, expect } from 'vitest';
import { batterySchema, engineSchema, engineSize, specificationSchema, stateOfChargePercentage } from './specification';
import { identifierSchema, licensePlateSchema } from './identifier';
import { convertPressure, tireLoad, tireMaxSpeed, tireOverallDiameter, tireSizeCode, tiresSchema } from './tires';
import { units } from '../units';

const VIN = '1HGBJ41JHMN109186';

describe('tires', () => {
  test('default tires build a valid size code', () => {
    expect(tireSizeCode(tiresSchema.parse({}))).toBe('205/55 R16 91H');
  });

  test('load index is validated', () => {
    expect(tiresSchema.safeParse({ load_index: 999 }).success).toBe(false);
  });

  test('speed index is validated', () => {
    expect(tiresSchema.safeParse({ max_speed_index: 'Z' }).success).toBe(false);
  });

  test('speed index is normalized', () => {
    expect(tiresSchema.parse({ max_speed_index: 'h' }).max_speed_index).toBe('H');
  });

  test('load is reported in the requested unit', () => {
    const tires = tiresSchema.parse({ load_index: 91 });

    expect(tireLoad(tires)).toBeCloseTo(615.07, 2);

    expect(tireLoad(tires, 'lb')).toBeCloseTo(1356, 0);
  });

  test('max speed is reported in the requested unit', () => {
    const tires = tiresSchema.parse({ max_speed_index: 'H' });

    expect(tireMaxSpeed(tires, 'km/h')).toBeCloseTo(210, 7);

    expect(tireMaxSpeed(tires, 'mi/h')).toBeCloseTo(130.487, 2);
  });

  test('size code uses the size the tires actually have', () => {
    const tires = tiresSchema.parse({
      width: { value: 235, unit: 'mm' },
      aspect_ratio: 0.5,
      construction: 'R',
      rim_diameter: { value: 17, unit: 'in' },
      load_index: 104,
      max_speed_index: 'V',
    });

    expect(tireSizeCode(tires)).toBe('235/50 R17 (104)V');

    expect(tireOverallDiameter(tires)).toBeCloseTo(666.8, 1);
  });

  test('load index of a hundred is written between brackets', () => {
    expect(tireSizeCode(tiresSchema.parse({ load_index: 100 }))).toContain('(100)');
  });

  test('pressure can be converted', () => {
    const inBar = convertPressure(tiresSchema.parse({}).default_pressure, 'bar');

    expect(inBar.front_left.value).toBeCloseTo(2.2752, 3);
  });
});

describe('identifier', () => {
  test('vin is normalized', () => {
    expect(identifierSchema.parse({ vin: ' 1hgbj41jhmn109186 ' }).vin).toBe(VIN);
  });

  test('vin must have 17 characters', () => {
    expect(identifierSchema.safeParse({ vin: 'TOOSHORT' }).success).toBe(false);
  });

  test('vin must not contain forbidden letters', () => {
    expect(identifierSchema.safeParse({ vin: '1HGBJ41JHMNI09186' }).success).toBe(false);
  });

  test('license plate pattern must be a valid regex', () => {
    expect(licensePlateSchema.safeParse({ value: 'ABC-123', pattern: '[unclosed' }).success).toBe(false);
  });
});

describe('engine', () => {
  test('size is the sum of the cylinders', () => {
    expect(engineSize(engineSchema.parse({ cylinders_count: 4 }))).toEqual({ value: 1500, unit: 'cc' });
  });

  test('size keeps the unit of the cylinder', () => {
    const engine = engineSchema.parse({ cylinders_count: 6, cylinder_size: { value: 2, unit: 'l' } });

    expect(engineSize(engine).value).toBe(12);
  });
});

describe('battery', () => {
  test('state of charge in percentages is kept', () => {
    expect(stateOfChargePercentage(batterySchema.parse({ state_of_charge: { value: 80, unit: '%' } }))).toBe(80);
  });

  test('state of charge is converted from voltage', () => {
    const battery = batterySchema.parse({ state_of_charge: { value: 12.32, unit: 'V' } });

    expect(stateOfChargePercentage(battery)).toBeCloseTo(50, 7);
  });

  test('battery without state of charge', () => {
    expect(stateOfChargePercentage(batterySchema.parse({}))).toBeNull();
  });

  test('battery capacity can be converted', () => {
    const battery = batterySchema.parse({ capacity: { value: 50, unit: 'kWh' } });

    expect(units.convert(battery.capacity.value, 'energy', battery.capacity.unit, 'MJ')).toBeCloseTo(180, 7);
  });
});

describe('specification', () => {
  test('specification keeps its defaults', () => {
    const spec = specificationSchema.parse({ color: 'red', body_style: 'suv', engine: {}, fuel: {} });

    expect(spec.transmission_type).toBe('auto');

    expect(spec.drivetrain).toBe('front');

    expect(spec.battery).toBeUndefined();
  });

  test('a unit from the wrong family is rejected', () => {
    expect(engineSchema.safeParse({ cylinder_size: { value: 2, unit: 'km' } }).success).toBe(false);
  });
});
