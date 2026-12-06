// Calendar dates are 'YYYY-MM-DD' strings; arithmetic runs in UTC so time zones never shift a day.

const toUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);

  return Date.UTC(y, m - 1, d);
};

const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);

  const target = new Date(Date.UTC(y, m - 1 + months, 1));

  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();

  target.setUTCDate(Math.min(d, lastDay));

  return fromUtc(target.getTime());
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * 86_400_000);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** 0 = Sunday, as Date.getDay(). */
export function weekdayOf(date: string): number {
  return new Date(toUtc(date)).getUTCDay();
}

/** Today's local calendar date. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');

  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Local date and time to the minute, 'YYYY-MM-DDTHH:mm'; sorts as a string. */
export function nowLocal(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');

  return `${today(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}
