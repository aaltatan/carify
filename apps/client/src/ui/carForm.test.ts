import { test, expect } from 'vitest';
import { emptyCarForm, fromCarForm, toCarForm } from './carForm';

const prefs = { currency: 'USD', length: 'km', volume: 'l', pressure: 'psi', fuel_efficiency: 'km/L' };

test('make, model and year are enough', () => {
  const form = { ...emptyCarForm(prefs), make: 'Toyota', model: 'Corolla', year: '٢٠١٩' };

  expect(fromCarForm(form, prefs)).toEqual({ ok: true, profile: { make: 'Toyota', model: 'Corolla', year: 2019 } });
});

test('missing make and a bad year are reported per field', () => {
  const result = fromCarForm({ ...emptyCarForm(prefs), model: 'Corolla', year: 'abc' }, prefs);

  expect(result.ok).toBe(false);

  expect(!result.ok && Object.keys(result.errors).sort()).toEqual(['make', 'year']);
});

test('an invalid VIN is reported on the vin field', () => {
  const form = { ...emptyCarForm(prefs), make: 'T', model: 'C', year: '2019', vin: 'SHORT' };

  const result = fromCarForm(form, prefs);

  expect(!result.ok && Object.keys(result.errors)).toEqual(['vin']);
});

test('choosing electric adds a specification with the fuel type', () => {
  const form = { ...emptyCarForm(prefs), make: 'Tesla', model: '3', year: '2022', fuel_type: 'electric' as const };

  const result = fromCarForm(form, prefs);

  expect(result.ok && result.profile.specification?.fuel.type).toBe('electric');
});

test('purchase price is stored in minor units and dates pass through', () => {
  const form = {
    ...emptyCarForm(prefs),
    make: 'T',
    model: 'C',
    year: '2019',
    purchase_date: '2020-05-01',
    purchase_price: '12,500.50',
    purchase_odometer: { text: '30000', unit: 'km' },
    registration_expiry: '2027-01-31',
  };

  const result = fromCarForm(form, prefs);

  expect(result.ok && result.profile.purchase_info).toMatchObject({
    date: '2020-05-01',
    price_minor: 1250050,
    odometer_at_purchase: { value: 30000, unit: 'km' },
  });

  expect(result.ok && result.profile.insurance_and_registration).toEqual({ registration_expiry_date: '2027-01-31' });
});

test('a profile survives a round trip through the form', () => {
  const profile = {
    make: 'Toyota',
    model: 'Corolla',
    year: 2019,
    nickname: 'Silver',
    identifier: { vin: '1HGBJ41JHMN109186', license_plate: { value: 'ABC-123', type: 'permanent' as const } },
    purchase_info: { date: '2020-05-01', price_minor: 1250050, status: 'used' as const, notes: '' },
  };

  const result = fromCarForm(toCarForm(profile, prefs), prefs);

  expect(result.ok && result.profile).toMatchObject(profile);
});
