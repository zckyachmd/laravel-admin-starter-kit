import { expect, test } from 'vitest';
import { userDetailHref } from '@/features/users/lib/user-detail-links';

test('retains the directory query when opening the Security tab', () => {
  const target = new URL(userDetailHref(42, 'security', '?q=Nara&lang=id'), 'https://example.test');
  expect(target.pathname).toBe('/users/42');
  expect(target.searchParams.get('tab')).toBe('security');
  expect(target.searchParams.get('action')).toBeNull();
  expect(target.searchParams.get('from')).toBe('q=Nara&lang=id');
  expect(target.searchParams.get('lang')).toBe('id');
});
