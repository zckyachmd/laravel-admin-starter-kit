import { expect, test } from 'vitest';
import { alternativeLocale, defaultLocale, localeNames, parseLocale } from '@/locales';

test('only accepts supported explicit URL locales, leaving preference fallback to the caller', () => {
  expect(parseLocale('id')).toBe('id');
  expect(parseLocale('en')).toBe('en');
  expect(parseLocale('ID')).toBeUndefined();
  expect(parseLocale('fr')).toBeUndefined();
  expect(parseLocale(null)).toBeUndefined();
  expect(defaultLocale).toBe('en');
});


test('language switching uses the shared names of the target locale', () => {
  expect(localeNames[alternativeLocale('en')]).toBe('Bahasa Indonesia');
  expect(localeNames[alternativeLocale('id')]).toBe('English');
});

test('feature lookups retain localized count and query interpolation', async () => {
  const { notificationsCopy } = await import('@/locales/notifications');
  const { workspaceToolsCopy } = await import('@/locales/workspace-tools');
  expect(notificationsCopy.en.unread(3)).toBe('3 unread');
  expect(notificationsCopy.id.unread(3)).toBe('3 belum dibaca');
  expect(workspaceToolsCopy.en.noMatches('Access')).toBe('No results for “Access”');
  expect(workspaceToolsCopy.id.noMatches('Akses')).toBe('Tidak ada hasil untuk “Akses”');
});
