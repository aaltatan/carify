export function currencyDecimals(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

/** Scales via the decimal string form, so 1.005 USD is 101 cents and not 100. */
export function toMinor(amount: number, currency: string): number {
  return Math.round(Number(`${amount}e${currencyDecimals(currency)}`));
}

export function fromMinor(minor: number, currency: string): number {
  return Number(`${minor}e-${currencyDecimals(currency)}`);
}

export function formatMoney(minor: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(fromMinor(minor, currency));
}
