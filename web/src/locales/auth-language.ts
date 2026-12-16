import { useSyncExternalStore } from 'react';
import { defaultLocale, parseLocale, type Locale } from './index';

const storageKey = 'portal.auth.language';
const changeEvent = 'portal:auth-language-change';
let inactiveStorageLocale: Locale | undefined;

export function localeFromBrowser(languages: readonly string[]): Locale {
  for (const language of languages) {
    const locale = parseLocale(language.toLowerCase().split(/[-_]/, 1)[0]);
    if (locale) return locale;
  }

  return defaultLocale;
}

function initialLocale(): Locale {
  if (typeof window === 'undefined') return defaultLocale;
  if (inactiveStorageLocale) return inactiveStorageLocale;
  try {
    const saved = parseLocale(window.localStorage.getItem(storageKey));
    if (saved) return saved;
  } catch { /* Browser settings still apply if storage is blocked. */ }

  const { languages, language } = window.navigator;
  return localeFromBrowser(languages?.length ? languages : [language]);
}

export function subscribeAuthLocale(listener: () => void): () => void {
  function onStorage(event: StorageEvent) {
    if ((event.key === storageKey || event.key === null) && event.storageArea === window.localStorage) {
      inactiveStorageLocale = undefined;
      listener();
    }
  }
  window.addEventListener(changeEvent, listener);
  window.addEventListener('languagechange', listener);
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('languagechange', listener);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(changeEvent, listener);
  };
}

export function readAuthLocale(explicit: unknown): Locale {
  return parseLocale(explicit) ?? initialLocale();
}

export function useAuthLocale(explicit: unknown): Locale {
  const preferred = useSyncExternalStore(subscribeAuthLocale, initialLocale, () => defaultLocale);
  return parseLocale(explicit) ?? preferred;
}

export function rememberAuthLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(storageKey, locale);
    inactiveStorageLocale = undefined;
  } catch { inactiveStorageLocale = locale; }
  window.dispatchEvent(new Event(changeEvent));
}
