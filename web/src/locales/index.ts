export type Locale = 'en' | 'id';

export const defaultLocale: Locale = 'en';

export const localeNames: Record<Locale, string> = { en: 'English', id: 'Bahasa Indonesia' };

export function alternativeLocale(locale: Locale): Locale {
  return locale === 'en' ? 'id' : 'en';
}

export function parseLocale(value: unknown): Locale | undefined {
  return value === 'en' || value === 'id' ? value : undefined;
}
