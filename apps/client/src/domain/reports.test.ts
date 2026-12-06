import { test, expect } from 'vitest';
import { costPerKm, distanceDriven, type Spend, toSpends, totalsByCategory, totalsByMonth, totalsByServiceType, totalsByYear } from './reports';

const rec = (kind: string, date: string, data: object) => ({ id: date + kind, car_id: 'c', kind, date, created_at: '', data: { date, ...data } }) as never;

const records = [
  rec('service', '2026-01-10', { service_type: 'oil_change', cost_minor: 4500, parts_replaced: [] }),
  rec('service', '2026-01-20', { service_type: 'repair', cost_minor: 10000, parts_replaced: [] }),
  rec('service', '2026-02-01', { service_type: 'tire_rotation', parts_replaced: [] }),
  rec('fuel', '2026-02-05', { volume: { value: 40, unit: 'l' }, total_price_minor: 6000 }),
  rec('charging', '2026-03-01', { energy: { value: 40, unit: 'kWh' }, total_price_minor: 1200 }),
  rec('expense', '2026-03-15', { category: 'insurance', amount_minor: 50000 }),
  rec('expense', '2025-12-31', { category: 'tolls', amount_minor: 300 }),
  rec('reading', '2026-03-20', { odometer: { value: 1, unit: 'km' } }),
];

const spends: Spend[] = toSpends(records);

test('every paid record becomes one spend; unpaid ones and readings are skipped', () => {
  expect(spends).toHaveLength(6);
});

test('services count as maintenance, or repair, with their service type', () => {
  expect(spends.find((s) => s.date === '2026-01-10')).toEqual({
    date: '2026-01-10',
    amount_minor: 4500,
    category: 'maintenance',
    service_type: 'oil_change',
  });

  expect(spends.find((s) => s.date === '2026-01-20')?.category).toBe('repair');
});

test('totals by month for one year', () => {
  expect(totalsByMonth(spends, 2026)).toEqual([14500, 6000, 51200, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('totals by year', () => {
  expect(totalsByYear(spends)).toEqual({ '2025': 300, '2026': 71700 });
});

test('totals by category within a date range', () => {
  expect(totalsByCategory(spends, '2026-01-01', '2026-12-31')).toEqual({
    maintenance: 4500,
    repair: 10000,
    fuel: 6000,
    charging: 1200,
    insurance: 50000,
  });
});

test('totals by service type only count services', () => {
  expect(totalsByServiceType(spends)).toEqual({ oil_change: 4500, repair: 10000 });
});

test('cost per km', () => {
  expect(costPerKm(spends, 1000)).toBeCloseTo(72, 7);

  expect(costPerKm(spends, 0)).toBeNull();
});

test('distance driven counts from the last reading before the period', () => {
  const readings = [
    { date: '2025-12-20', km: 900 },
    { date: '2026-01-05', km: 1000 },
    { date: '2026-06-01', km: 6000 },
    { date: '2026-03-01', km: 3000 },
    { date: '2027-01-02', km: 9000 },
  ];

  expect(distanceDriven(readings, '2026-01-01', '2026-12-31')).toBe(5100);

  expect(distanceDriven(readings.slice(0, 2), '2026-01-01', '2026-12-31')).toBe(100);

  expect(distanceDriven(readings.slice(1, 2), '2026-01-01', '2026-12-31')).toBe(0);

  expect(distanceDriven(readings)).toBe(8100);
});
