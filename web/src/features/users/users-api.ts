import { api } from '../../shared/api/client';
import type { operations } from '../../shared/api/generated/v1';
import { IdentityError } from '../auth/auth-api';

type ListUsers = operations['listAdminUsers'];
type UsersQuery = NonNullable<ListUsers['parameters']['query']>;
export type UsersPage = ListUsers['responses'][200]['content']['application/json'];

export const maxPage = 10_000;
export const maxSearchLength = 100;

export function usersQuery(search: URLSearchParams) {
  const q = Array.from(search.get('q')?.trim() ?? '').slice(0, maxSearchLength).join('');
  const status = search.get('status');
  const rawPage = search.get('page') ?? '';
  const page = /^[0-9]+$/.test(rawPage) ? Number(rawPage) : 1;

  return {
    q: q || undefined,
    status: status === 'active' || status === 'disabled' ? status : undefined,
    page: page >= 1 && page <= maxPage ? page : 1,
  } satisfies UsersQuery;
}

export async function listUsers(query: UsersQuery, signal: AbortSignal): Promise<UsersPage> {
  const { response, data } = await api.GET('/api/v1/admin/users', { params: { query }, signal });
  if (response.status !== 200 || !data) throw new IdentityError(response.status);
  return data;
}
