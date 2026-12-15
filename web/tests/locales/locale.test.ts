import { expect, test } from 'vitest';
import { defaultLocale, parseLocale } from '@/locales';

test('only accepts supported explicit URL locales, leaving preference fallback to the caller', () => {
  expect(parseLocale('id')).toBe('id');
  expect(parseLocale('en')).toBe('en');
  expect(parseLocale('ID')).toBeUndefined();
  expect(parseLocale('fr')).toBeUndefined();
  expect(parseLocale(null)).toBeUndefined();
  expect(defaultLocale).toBe('en');
});
