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

/** "Due at 60,000 km · Due on 1 Jan 2027 · About 12 Nov 2026"; the estimate only when it comes first. */
export function dueText(
  item: { dueKm: number | null; dueDate: string | null; estimatedDate?: string },
  unit: string,
  language: string,
  t: T,
): string {
  const { dueKm, dueDate, estimatedDate } = item;

  const early = estimatedDate !== undefined && (dueDate === null || estimatedDate < dueDate);

  return [
    dueKm === null ? null : t('maintenance.due_at_km', { km: formatDistance(dueKm, unit, language, t) }),
    dueDate === null ? null : t('maintenance.due_on', { date: formatDate(dueDate, language) }),
    early ? t('maintenance.due_about', { date: formatDate(estimatedDate, language) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
