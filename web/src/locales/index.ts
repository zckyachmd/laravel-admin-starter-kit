export type Locale = 'en' | 'id';

export const defaultLocale: Locale = 'en';

export function parseLocale(value: unknown): Locale | undefined {
  return value === 'en' || value === 'id' ? value : undefined;
}
