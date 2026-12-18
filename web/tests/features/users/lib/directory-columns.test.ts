import { expect, test } from 'vitest';
import { defaultHiddenDirectoryColumns, optionalDirectoryColumns, readDirectoryColumns, writeDirectoryColumns } from '@/features/users/lib/directory-columns';
import { directoryReturnSearch } from '@/features/users/lib/user-detail-links';

test('absent and invalid-only preferences use defaults; empty is explicit', () => {
  expect(readDirectoryColumns(new URLSearchParams())).toEqual(defaultHiddenDirectoryColumns);
  expect(readDirectoryColumns(new URLSearchParams('columns=unknown,email,private'))).toEqual(defaultHiddenDirectoryColumns);
  expect(readDirectoryColumns(new URLSearchParams('columns='))).toEqual(new Set(optionalDirectoryColumns));
});

test('shares only supported keys once in canonical order and preserves other search state', () => {
  const search = new URLSearchParams('q=Nara&columns=created_at,unknown,status,created_at');
  writeDirectoryColumns(search, readDirectoryColumns(search));
  expect(search.getAll('columns')).toEqual(['status,created_at']);
  expect(search.get('q')).toBe('Nara');
  writeDirectoryColumns(search, defaultHiddenDirectoryColumns);
  expect(search.has('columns')).toBe(false);
});

test('drawer return keeps explicit empty columns but removes unsupported values', () => {
  expect(directoryReturnSearch('columns=&role=app-admin&page=4&foreign=hidden', 'id').toString())
    .toBe('columns=&role=app-admin&page=4&lang=id');
  expect(directoryReturnSearch('columns=bad,security,security', 'en').get('columns')).toBe('security');
});
