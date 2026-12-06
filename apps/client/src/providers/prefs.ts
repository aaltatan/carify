import type { Language } from '../i18n';

export type Prefs = {
  language: Language;
  currency: string;
  length: string;
  volume: string;
  pressure: string;
  fuel_efficiency: string;
  soon_km: number;
  soon_days: number;
  /** Device-local: when scheduled notifications fire, local HH:mm. */
  notify_time: string;
  /** Device-local: days before an insurance or registration expiry to warn. */
  doc_lead_days: number;
  /** Device-local: days without a km reading before a reminder to enter one; 0 turns it off. */
  km_nudge_days: number;
};

export const DEFAULT_PREFS: Omit<Prefs, 'language'> = {
  currency: 'USD',
  length: 'km',
  volume: 'l',
  pressure: 'kPa',
  fuel_efficiency: 'km/L',
  soon_km: 1000,
  soon_days: 30,
  notify_time: '09:00',
  doc_lead_days: 30,
  km_nudge_days: 30,
};

/** Units offered in settings: the sensible subset of each registry family for a car owner. */
export const PREF_UNITS = {
  length: ['km', 'mi'],
  volume: ['l', 'gal', 'uk_gal'],
  pressure: ['kPa', 'psi', 'bar'],
  fuel_efficiency: ['km/L', 'mi/gal'],
} as const;

export type PrefUnitKey = keyof typeof PREF_UNITS;
