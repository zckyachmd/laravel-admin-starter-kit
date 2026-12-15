import { expect, test } from 'vitest';
import { localeFromBrowser, readAuthLocale } from '@/locales/auth-language';

test.each([
  [['id-ID', 'en-US'], 'id'],
  [['fr-FR', 'ID-id', 'en'], 'id'],
  [['en-GB', 'id'], 'en'],
  [['fr-FR', 'de-DE'], 'en'],
  [[], 'en'],
] as const)('prefers the first supported browser language in %j', (languages, expected) => {
  expect(localeFromBrowser(languages)).toBe(expected);
});

test('an explicit supported language wins even without a browser', () => {
  expect(readAuthLocale('id')).toBe('id');
  expect(readAuthLocale('fr')).toBe('en');
});
