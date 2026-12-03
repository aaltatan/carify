import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { I18nManager } from 'react-native';

import * as enums from '../domain/enums';
import ar from './ar.json';
import en from './en.json';

export type Language = 'en' | 'ar';

/** i18n key prefix per enum, e.g. t(`service_type.${value}`). */
export const ENUM_GROUPS = {
  service_type: enums.SERVICE_TYPES,
  expense_category: enums.EXPENSE_CATEGORIES,
  fuel_type: enums.FUEL_TYPES,
  body_style: enums.BODY_STYLES,
  transmission_type: enums.TRANSMISSION_TYPES,
  drivetrain: enums.DRIVETRAIN_TYPES,
  aspiration: enums.ASPIRATION_TYPES,
  purchase_status: enums.PURCHASE_STATUSES,
  condition: enums.VEHICLE_CONDITIONS,
  plate_type: enums.LICENSE_PLATE_TYPES,
  tire_construction: enums.TIRE_CONSTRUCTIONS,
} as const;

export function pickLanguage(deviceLanguage: string | null): Language {
  return deviceLanguage === 'ar' ? 'ar' : 'en';
}

// Started when this module loads, so screens never render before i18next exists; the saved
// language is applied later by initI18n. Resources are bundled, so the init is synchronous.
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});

export async function initI18n(language: Language): Promise<typeof i18n> {
  await i18n.changeLanguage(language);

  return i18n;
}

/** Switches language; when the layout direction changes the app must reload for RTL to apply. */
export async function applyLanguage(language: Language): Promise<void> {
  await initI18n(language);

  const rtl = language === 'ar';

  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);

    I18nManager.forceRTL(rtl);

    const Updates = await import('expo-updates');

    await Updates.reloadAsync();
  }
}

export default i18n;

export type Translate = (key: string, options?: Record<string, unknown>) => string;

/** useTranslation with a plain string-key t(), since most keys here are built from enum values. */
export function useT(): { t: Translate; language: Language } {
  const { t, i18n: instance } = useTranslation();

  return { t: t as unknown as Translate, language: instance.language as Language };
}
