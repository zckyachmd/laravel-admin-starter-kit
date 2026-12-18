import { expect, test } from 'vitest';
import { directorySortHeader, readDirectorySort } from '@/features/users/lib/directory-sort';

test('the directory defaults to Name ascending and only allows supported sort values', () => {
  expect(readDirectorySort(null)).toBeUndefined();
  expect(readDirectorySort('name_asc')).toBeUndefined();
  expect(readDirectorySort('security_asc')).toBeUndefined();
  expect(readDirectorySort('last_seen_at_desc')).toBeUndefined();
  expect(readDirectorySort('last_login_at_desc')).toBe('last_login_at_desc');
  expect(directorySortHeader('name', undefined)).toEqual({ direction: 'ascending', next: 'name_desc' });
});

test('only the active field has a direction; status begins ascending and timestamps newest first', () => {
  expect(directorySortHeader('status', 'name_desc')).toEqual({ direction: undefined, next: 'status_asc' });
  expect(directorySortHeader('last_login_at', 'status_asc')).toEqual({ direction: undefined, next: 'last_login_at_desc' });
  expect(directorySortHeader('created_at', 'created_at_desc')).toEqual({ direction: 'descending', next: 'created_at_asc' });
  expect(directorySortHeader('name', 'created_at_desc')).toEqual({ direction: undefined, next: 'name_asc' });
});
