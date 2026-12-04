// Task 3 moves this next to the i18n setup.
export type Language = 'en' | 'ar';

export type Prefs = {
  language: Language;
  currency: string;
  length: string;
  volume: string;
  pressure: string;
  fuel_efficiency: string;
  soon_km: number;
  soon_days: number;
};

export const DEFAULT_PREFS: Omit<Prefs, 'language'> = {
  currency: 'USD',
  length: 'km',
  volume: 'l',
  pressure: 'kPa',
  fuel_efficiency: 'km/L',
  soon_km: 1000,
  soon_days: 30,
};

/** Units offered in settings: the sensible subset of each registry family for a car owner. */
export const PREF_UNITS = {
  length: ['km', 'mi'],
  volume: ['l', 'gal', 'uk_gal'],
  pressure: ['kPa', 'psi', 'bar'],
  fuel_efficiency: ['km/L', 'mi/gal'],
} as const;

export type PrefUnitKey = keyof typeof PREF_UNITS;
