import { api } from '../../shared/api/client';
import type { operations } from '../../shared/api/generated/v1';
import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';

type ListUsers = operations['listAdminUsers'];
type UsersQuery = NonNullable<ListUsers['parameters']['query']>;
export type UsersPage = ListUsers['responses'][200]['content']['application/json'];

type ListStatusHistory = operations['listAdminUserStatusHistory'];
export type StatusHistoryPage = ListStatusHistory['responses'][200]['content']['application/json'];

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

export async function listStatusHistory(userId: number, page: number, signal: AbortSignal): Promise<StatusHistoryPage> {
  const { response, data } = await api.GET('/api/v1/admin/users/status-history', {
    params: { query: { user_id: userId, page } },
    signal,
  });
  if (response.status !== 200 || !data) throw new IdentityError(response.status);
  return data;
}

export async function updateUserStatus(id: number, isDisabled: boolean) {
  try {
    const { response, data } = await api.PATCH('/api/v1/admin/users/{user}/status', {
      params: { path: { user: id } },
      body: { is_disabled: isDisabled },
      headers: await csrfHeaders(),
    });
    if (response.status !== 200 || !data) throw new IdentityError(response.status);
  } catch (error) {
    if (error instanceof IdentityError && error.status === 419 && await readSession() === null) {
      throw new IdentityError(401);
    }
    throw error;
  }
}
