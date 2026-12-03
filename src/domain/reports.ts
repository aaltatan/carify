import type { ExpenseCategory, ServiceType } from './enums';
import type { ChargingLog, Expense, FuelLog, ServiceRecord } from './schemas';

export type Spend = { date: string; amount_minor: number; category: ExpenseCategory; service_type?: ServiceType };

type AnyRecord =
  | { kind: 'service'; date: string; data: ServiceRecord }
  | { kind: 'fuel'; date: string; data: FuelLog }
  | { kind: 'charging'; date: string; data: ChargingLog }
  | { kind: 'expense'; date: string; data: Expense }
  | { kind: 'reading'; date: string; data: unknown };

/** One spend per paid record. A service's cost is counted here once, never again as an expense. */
export function toSpends(records: readonly AnyRecord[]): Spend[] {
  const spends: Spend[] = [];

  for (const record of records) {
    switch (record.kind) {
      case 'service': {
        const { cost_minor, service_type } = record.data;

        if (cost_minor !== undefined) {
          spends.push({
            date: record.date,
            amount_minor: cost_minor,
            category: service_type === 'repair' ? 'repair' : 'maintenance',
            service_type,
          });
        }

        break;
      }

      case 'fuel':
      case 'charging': {
        const amount = record.data.total_price_minor;

        if (amount !== undefined) {
          spends.push({ date: record.date, amount_minor: amount, category: record.kind });
        }

        break;
      }

      case 'expense':
        spends.push({ date: record.date, amount_minor: record.data.amount_minor, category: record.data.category });

        break;
    }
  }

  return spends;
}

const inRange = (spend: Spend, from?: string, to?: string) =>
  (from === undefined || spend.date >= from) && (to === undefined || spend.date <= to);

function sumBy<K extends string>(spends: readonly Spend[], key: (spend: Spend) => K | undefined): Partial<Record<K, number>> {
  const totals: Partial<Record<K, number>> = {};

  for (const spend of spends) {
    const k = key(spend);

    if (k !== undefined) {
      totals[k] = (totals[k] ?? 0) + spend.amount_minor;
    }
  }

  return totals;
}

export function totalsByMonth(spends: readonly Spend[], year: number): number[] {
  const months = new Array<number>(12).fill(0);

  for (const spend of spends) {
    if (spend.date.startsWith(`${year}-`)) {
      months[Number(spend.date.slice(5, 7)) - 1] += spend.amount_minor;
    }
  }

  return months;
}

export function totalsByYear(spends: readonly Spend[]): Partial<Record<string, number>> {
  return sumBy(spends, (spend) => spend.date.slice(0, 4));
}

export function totalsByCategory(spends: readonly Spend[], from?: string, to?: string) {
  return sumBy(spends.filter((s) => inRange(s, from, to)), (spend) => spend.category);
}

export function totalsByServiceType(spends: readonly Spend[], from?: string, to?: string) {
  return sumBy(spends.filter((s) => inRange(s, from, to)), (spend) => spend.service_type);
}

/** Minor units per km, or null when no distance was driven. */
export function costPerKm(spends: readonly Spend[], distanceKm: number): number | null {
  if (distanceKm <= 0) {
    return null;
  }

  return spends.reduce((sum, spend) => sum + spend.amount_minor, 0) / distanceKm;
}

/** km driven within [from, to]: the highest reading in the period minus the lowest; 0 with fewer than two. */
export function distanceDriven(readings: readonly { date: string; km: number }[], from: string, to: string): number {
  const inside = readings.filter((r) => r.date >= from && r.date <= to).map((r) => r.km);

  if (inside.length < 2) {
    return 0;
  }

  return Math.max(...inside) - Math.min(...inside);
}
