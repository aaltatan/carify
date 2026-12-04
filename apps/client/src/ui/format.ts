import { formatMoney } from '../domain/money';
import { type FamilyId, labelKey, units } from '../domain/units';

type T = (key: string, options?: Record<string, unknown>) => string;

export function formatNumber(value: number, language: string, digits = 0): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
}

/** A km value shown in the user's length unit, e.g. "62,137 mi". */
export function formatDistance(km: number, unit: string, language: string, t: T): string {
  return `${formatNumber(units.convert(km, 'length', 'km', unit), language)} ${t(labelKey('length', unit))}`;
}

export function formatQuantity(q: { value: number; unit: string }, family: FamilyId, language: string, t: T, digits = 1) {
  return `${formatNumber(q.value, language, digits)} ${t(labelKey(family, q.unit))}`;
}

export function money(minor: number, currency: string, language: string): string {
  return formatMoney(minor, currency, language);
}

export function formatDate(date: string, language: string): string {
  const [y, m, d] = date.split('-').map(Number);

  return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(y, m - 1, d));
}
