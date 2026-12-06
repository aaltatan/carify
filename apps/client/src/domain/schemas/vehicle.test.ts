import { describe, test, expect } from 'vitest';
import { averageFuelEfficiency, efficiencyByMonth, fuelPriceByMonth, totalDistance } from '../records';
import { chargingLogSchema, expenseSchema, fuelLogSchema, serviceRecordSchema } from './records';
import { vehicleProfileSchema } from './vehicle';

const fuel = (date: string, litres: number, km: number, is_full_tank = true) =>
  fuelLogSchema.parse({ date, volume: { value: litres, unit: 'l' }, odometer: { value: km, unit: 'km' }, is_full_tank });

describe('vehicle', () => {
  test('vehicle builds with only the essentials', () => {
    const vehicle = vehicleProfileSchema.parse({ make: 'Toyota', model: 'Corolla', year: 2019 });

    expect(vehicle.make).toBe('Toyota');

    expect(vehicle.specification).toBeUndefined();
  });

  test('year cannot be in the future', () => {
    expect(vehicleProfileSchema.safeParse({ make: 'Toyota', model: 'Corolla', year: 3000 }).success).toBe(false);
  });

  test('next year model is allowed', () => {
    const year = new Date().getFullYear() + 1;

    expect(vehicleProfileSchema.safeParse({ make: 'Toyota', model: 'Corolla', year }).success).toBe(true);
  });

  test('year before the first automobile is rejected', () => {
    expect(vehicleProfileSchema.safeParse({ make: 'X', model: 'Y', year: 1885 }).success).toBe(false);
  });

  test('vehicle round trips through json', () => {
    const vehicle = vehicleProfileSchema.parse({
      make: 'Toyota',
      model: 'Corolla',
      year: 2019,
      identifier: { vin: '1HGBJ41JHMN109186', license_plate: { value: 'ABC-123' } },
      tires: {},
    });

    expect(vehicleProfileSchema.parse(JSON.parse(JSON.stringify(vehicle)))).toEqual(vehicle);
  });
});

describe('fuel logs', () => {
  test('efficiency is measured between full tanks', () => {
    expect(averageFuelEfficiency([fuel('2024-01-01', 40, 1000), fuel('2024-01-15', 40, 1500)])).toEqual({
      value: 12.5,
      unit: 'km/L',
    });
  });

  // car-care dropped partial fills (12.5 here); their litres were burned too, so they count.
  test('partial fill ups count toward the next full tank', () => {
    const logs = [fuel('2024-01-01', 40, 1000), fuel('2024-01-10', 20, 1250, false), fuel('2024-01-15', 40, 1500)];

    expect(averageFuelEfficiency(logs)?.value).toBeCloseTo(500 / 60, 7);
  });

  test('a partial fill between two full tanks is not lost', () => {
    const logs = [fuel('2024-01-01', 40, 1000), fuel('2024-01-05', 20, 1300, false), fuel('2024-01-10', 20, 1600)];

    expect(averageFuelEfficiency(logs)?.value).toBeCloseTo(15, 7);
  });

  test('partial fills before the first full tank are not counted', () => {
    const logs = [fuel('2024-01-01', 30, 900, false), fuel('2024-01-02', 40, 1000), fuel('2024-01-15', 40, 1500)];

    expect(averageFuelEfficiency(logs)?.value).toBeCloseTo(12.5, 7);
  });

  test('efficiency can be reported in miles per gallon', () => {
    const logs = [fuel('2024-01-01', 40, 1000), fuel('2024-01-15', 40, 1500)];

    expect(averageFuelEfficiency(logs, 'mi/gal')?.value).toBeCloseTo(29.4018, 3);
  });

  test('efficiency is null without enough data', () => {
    expect(averageFuelEfficiency([fuel('2024-01-01', 40, 1000)])).toBeNull();
  });

  test('total distance spans the whole log', () => {
    const logs = [fuel('2024-01-01', 40, 1000), fuel('2024-01-15', 40, 1500)];

    expect(totalDistance(logs)).toBeCloseTo(500, 7);

    expect(totalDistance(logs, 'mi')).toBeCloseTo(310.6857, 3);
  });
});

describe('care records', () => {
  test('service record defaults', () => {
    const record = serviceRecordSchema.parse({ date: '2024-05-01', service_type: 'brakes' });

    expect(record.parts_replaced).toEqual([]);

    expect(record.cost_minor).toBeUndefined();
  });

  test('charging log uses energy units', () => {
    expect(chargingLogSchema.safeParse({ date: '2024-05-01', energy: { value: 42, unit: 'kWh' } }).success).toBe(true);

    expect(chargingLogSchema.safeParse({ date: '2024-05-01', energy: { value: 42, unit: 'l' } }).success).toBe(false);
  });

  test('expense needs a positive amount', () => {
    expect(expenseSchema.safeParse({ date: '2024-05-01', category: 'fuel', amount_minor: -1 }).success).toBe(false);
  });

  test('money is in whole minor units', () => {
    expect(expenseSchema.safeParse({ date: '2024-05-01', category: 'fuel', amount_minor: 1.5 }).success).toBe(false);
  });

  test('dates are calendar dates', () => {
    expect(expenseSchema.safeParse({ date: '2024-5-1', category: 'fuel', amount_minor: 1 }).success).toBe(false);
  });

  test('fuel log defaults to gasoline', () => {
    const log = fuelLogSchema.parse({ date: '2024-05-01', volume: { value: 40, unit: 'l' } });

    expect(log.fuel_type).toBe('gasoline');

    expect(log.is_full_tank).toBe(true);
  });
});

describe('fuel by month', () => {
  test('efficiency falls in the month each full-tank stretch ended', () => {
    const logs = [fuel('2026-01-01', 40, 1000), fuel('2026-01-20', 40, 1500), fuel('2026-03-05', 50, 2100)];

    const months = efficiencyByMonth(logs, 2026);

    expect(months[0]?.value).toBeCloseTo(12.5);

    expect(months[1]).toBeNull();

    expect(months[2]?.value).toBeCloseTo(12);
  });

  test('price per litre is the paid total of the month over its litres', () => {
    const paid = (date: string, litres: number, minor: number) =>
      fuelLogSchema.parse({ date, volume: { value: litres, unit: 'l' }, total_price_minor: minor });

    const months = fuelPriceByMonth([paid('2026-02-01', 40, 6000), paid('2026-02-15', 20, 3600), paid('2025-02-01', 10, 900), fuel('2026-03-01', 30, 100)], 2026);

    expect(months[1]).toBe(160);

    expect(months[2]).toBeNull();

    expect(months[0]).toBeNull();
  });
});
