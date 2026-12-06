import { test, expect } from 'vitest';
import { anchorFor, computeDue, kmPerDay, type MaintenanceItem, maintenanceItemSchema } from './due';
import { presets } from './presets';

const oil: MaintenanceItem = {
  id: 'i1',
  car_id: 'c1',
  service_type: 'oil_change',
  interval_km: 10000,
  interval_months: 12,
  soon_km: 1000,
  soon_days: 30,
  enabled: true,
  schedule: null,
  done_at: null,
};

const anchor = { date: '2026-01-01', km: 50000 };

test('ok when far from both limits', () => {
  expect(computeDue(oil, anchor, 55000, '2026-06-01').status).toBe('ok');
});

test('soon by km', () => {
  expect(computeDue(oil, anchor, 59200, '2026-06-01').status).toBe('soon');
});

test('overdue by km', () => {
  expect(computeDue(oil, anchor, 60000, '2026-06-01').status).toBe('overdue');
});

test('soon by date', () => {
  expect(computeDue(oil, anchor, 51000, '2026-12-10').status).toBe('soon');
});

test('overdue by date', () => {
  expect(computeDue(oil, anchor, 51000, '2027-01-01').status).toBe('overdue');
});

test('the worse of km and date wins', () => {
  expect(computeDue(oil, anchor, 60500, '2026-12-10').status).toBe('overdue');
});

test('unknown current km still gives both due points', () => {
  expect(computeDue(oil, anchor, null, '2026-06-01')).toEqual({
    status: 'ok',
    dueKm: 60000,
    dueDate: '2027-01-01',
  });
});

test('date-only item ignores km', () => {
  expect(computeDue({ ...oil, interval_km: null }, anchor, 99999, '2026-06-01').status).toBe('ok');
});

test('no anchor km means no km due point', () => {
  expect(computeDue(oil, { date: '2026-01-01', km: null }, 70000, '2026-06-01').dueKm).toBeNull();
});

test('an item needs at least one interval', () => {
  expect(maintenanceItemSchema.safeParse({ ...oil, interval_km: null, interval_months: null }).success).toBe(false);

  expect(maintenanceItemSchema.safeParse(oil).success).toBe(true);
});

test('electric cars skip oil, engine filters, belts and spark plugs', () => {
  const types = presets.forFuel('electric').map((p) => p.service_type);

  expect(types).not.toContain('oil_change');

  expect(types).not.toContain('spark_plugs');

  expect(types).not.toContain('timing_belt');

  expect(types).toContain('cabin_filter');

  expect(types).toHaveLength(15);
});

test('diesel cars skip only spark plugs', () => {
  expect(presets.forFuel('diesel').map((p) => p.service_type)).toEqual(
    presets.forFuel('gasoline').map((p) => p.service_type).filter((type) => type !== 'spark_plugs'),
  );
});

test('gasoline cars get all 22 presets in order', () => {
  const list = presets.forFuel('gasoline');

  expect(list).toHaveLength(22);

  expect(list[0]).toMatchObject({ service_type: 'oil_change', interval_km: 10000, interval_months: 12 });

  expect(list[21]).toMatchObject({ service_type: 'inspection', interval_km: null, interval_months: 12 });
});

test('anchor prefers the last service', () => {
  const last = { date: '2026-05-01', km: 40000 };

  expect(anchorFor(last, { date: '2020-01-01', km: 0 }, { date: '2021-01-01', km: 100 }, '2026-01-01')).toEqual(last);
});

test('anchor falls back to the purchase', () => {
  expect(anchorFor(null, { date: '2020-01-01', km: 10 }, { date: '2021-01-01', km: 100 }, '2026-01-01')).toEqual({
    date: '2020-01-01',
    km: 10,
  });
});

test('a used car has no anchor until a service is logged', () => {
  const purchase = { date: '2020-01-01', km: 100000 };

  expect(anchorFor(null, purchase, { date: '2021-01-01', km: 100500 }, '2026-01-01', true)).toBeNull();

  const last = { date: '2019-05-01', km: 80000 };

  expect(anchorFor(last, purchase, null, '2026-01-01', true)).toEqual(last);
});

test('anchor falls back to the first reading and item creation', () => {
  expect(anchorFor(null, null, { date: '2021-01-01', km: 100 }, '2026-01-01')).toEqual({ date: '2026-01-01', km: 100 });

  expect(anchorFor(null, null, null, '2026-01-01')).toEqual({ date: '2026-01-01', km: null });
});

test('km per day comes from the recent readings when they span two weeks', () => {
  const readings = [
    { date: '2025-01-01', km: 0 },
    { date: '2026-05-01', km: 40000 },
    { date: '2026-05-31', km: 41500 },
  ];

  expect(kmPerDay(readings, '2026-06-01')).toBe(50);
});

test('km per day falls back to all readings, and is unknown with too little to go on', () => {
  expect(kmPerDay([{ date: '2026-01-01', km: 1000 }, { date: '2026-01-11', km: 2000 }], '2026-06-01')).toBeNull();

  expect(kmPerDay([{ date: '2025-01-01', km: 0 }, { date: '2026-05-25', km: 30000 }], '2026-06-01')).toBeCloseTo(30000 / 509);

  expect(kmPerDay([{ date: '2026-03-01', km: 5000 }, { date: '2026-05-01', km: 4000 }], '2026-06-01')).toBeNull();

  expect(kmPerDay([], '2026-06-01')).toBeNull();
});

test('the km due point gets an estimated date at the driving rate', () => {
  // 59,000 km left of 60,000 is 1,000 km; at 50 km a day that is 20 days.
  expect(computeDue(oil, anchor, 59000, '2026-06-01', 50).estimatedDate).toBe('2026-06-21');

  expect(computeDue(oil, anchor, 59000, '2026-06-01').estimatedDate).toBeUndefined();

  expect(computeDue(oil, anchor, 60500, '2026-06-01', 50).estimatedDate).toBeUndefined();
});
