import { getLocales } from 'expo-localization';
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { I18nManager, Platform } from 'react-native';
import type { Locale } from '../core/types';

/**
 * Texts are written in place as tr('עברית', 'English'): both languages sit next
 * to each other in the code, so nothing is ever missing a translation.
 */
export type Tr = (he: string, en: string) => string;

const LocaleContext = createContext<Locale>('he');

export function deviceLocale(): Locale {
  if (process.env.EXPO_PUBLIC_DEMO === '1') return 'he';
  return getLocales()[0]?.languageCode === 'he' ? 'he' : 'en';
}

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useTr(): Tr {
  const locale = useLocale();
  // Stable between renders: screens list it in effect dependencies.
  return useCallback((he: string, en: string) => (locale === 'he' ? he : en), [locale]);
}

/**
 * Hebrew runs right to left. On phones the layout direction is fixed at start-up,
 * so a language change takes effect the next time the app opens.
 */
export function applyDirection(locale: Locale): boolean {
  const rtl = locale === 'he';
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = locale;
    }
    return false;
  }
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== rtl) {
    I18nManager.forceRTL(rtl);
    return true; // needs a restart
  }
  return false;
}

/** Day names, Sunday first. */
export function dayNames(locale: Locale, short = false): string[] {
  if (locale === 'he') return short ? ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] : ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  return short ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
}

/** "14/12" style date for an ISO day. */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
}
