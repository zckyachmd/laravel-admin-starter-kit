import type { UsersQuery } from '../api/users-api';

export type DirectorySort = NonNullable<UsersQuery['sort']>;
const sortOptions = {
  name: ['name_asc', 'name_desc'],
  status: ['status_asc', 'status_desc'],
  last_login_at: ['last_login_at_asc', 'last_login_at_desc'],
  created_at: ['created_at_asc', 'created_at_desc'],
} as const satisfies Record<string, readonly [DirectorySort, DirectorySort]>;

export type DirectorySortColumn = keyof typeof sortOptions;
const availableSorts = Object.values(sortOptions).flat();

export function readDirectorySort(value: string | null): DirectorySort | undefined {
  return availableSorts.find((option) => option !== 'name_asc' && option === value);
}

export function directorySortHeader(column: DirectorySortColumn, current: DirectorySort | undefined) {
  const [ascending, descending] = sortOptions[column];
  const sort = current ?? 'name_asc';
  if (sort === ascending) return { direction: 'ascending' as const, next: descending };
  if (sort === descending) return { direction: 'descending' as const, next: ascending };
  return { direction: undefined, next: column === 'name' || column === 'status' ? ascending : descending };
}
