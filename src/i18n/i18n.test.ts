import * as enums from '../domain/enums';
import { labelKey, units } from '../domain/units';
import ar from './ar.json';
import en from './en.json';
import { ENUM_GROUPS, pickLanguage } from './index';

const flatten = (obj: object, prefix = ''): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

const has = (dict: object, key: string) => flatten(dict).includes(key);

test('english and arabic have identical key sets', () => {
  expect(flatten(ar).sort()).toEqual(flatten(en).sort());
});

test('no translation is empty', () => {
  for (const dict of [en, ar]) {
    const values = flatten(dict).map((k) => k.split('.').reduce((o: any, p) => o[p], dict));

    expect(values.filter((v) => typeof v !== 'string' || v.trim() === '')).toEqual([]);
  }
});

test('every enum value has a label in both languages', () => {
  for (const [group, values] of Object.entries(ENUM_GROUPS)) {
    for (const value of values) {
      expect([group, value, has(en, `${group}.${value}`)]).toEqual([group, value, true]);
    }
  }

  expect(ENUM_GROUPS.service_type).toBe(enums.SERVICE_TYPES);
});

test('every unit of every family has a label', () => {
  for (const id of units.families()) {
    for (const unit of units.family(id).units) {
      expect([labelKey(id, unit), has(en, labelKey(id, unit))]).toEqual([labelKey(id, unit), true]);
    }
  }
});

test('the first launch picks arabic only for arabic devices', () => {
  expect(pickLanguage('ar')).toBe('ar');

  expect(pickLanguage('fr')).toBe('en');

  expect(pickLanguage(null)).toBe('en');
});
