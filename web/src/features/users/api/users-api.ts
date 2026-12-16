import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';

type ListUsers = operations['listPortalUsers'];
type UsersQuery = NonNullable<ListUsers['parameters']['query']>;
type GeneratedUsersPage = ListUsers['responses'][200]['content']['application/json'];
export type UsersPage = Omit<GeneratedUsersPage, 'data' | 'meta'> & {
  data: Array<GeneratedUsersPage['data'][number] & { requires_setup?: boolean }>;
  meta: GeneratedUsersPage['meta'];
};

type ListStatusHistory = operations['listPortalUserStatusHistory'];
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
  const { response, data } = await api.GET('/api/v1/users', { params: { query }, signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function listStatusHistory(userId: number, page: number, signal: AbortSignal): Promise<StatusHistoryPage> {
  const { response, data } = await api.GET('/api/v1/users/status-history', {
    params: { query: { user_id: userId, page } },
    signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function updateUserStatus(id: number, isDisabled: boolean) {
  try {
    const { response, data } = await api.PATCH('/api/v1/users/{user}/status', {
      params: { path: { user: id }, header: await csrfHeaders() },
      body: { is_disabled: isDisabled },
    });
    if (response.status !== 200) throw new ApiHttpError(response.status);
    if (!data) throw new InvalidApiResponse();
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 419 && await sessionConfirmedExpired()) {
      throw new ApiHttpError(401);
    }
    throw error;
  }
}

export function usersExportUrl({ q, status }: Pick<UsersQuery, 'q' | 'status'>): string {
  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (status) query.set('status', status);
  return query.size ? `/api/v1/users/export?${query}` : '/api/v1/users/export';
}

export async function downloadUsersExport(query: Pick<UsersQuery, 'q' | 'status'>, signal: AbortSignal) {
  const response = await fetchWithApiTelemetry(usersExportUrl(query), {
    signal,
    credentials: 'same-origin',
    headers: { Accept: 'text/csv, application/json' },
  });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!response.headers.get('Content-Type')?.toLowerCase().startsWith('text/csv')) throw new InvalidApiResponse();

  const file = await response.blob();
  if (signal.aborted) return;
  const filename = response.headers.get('Content-Disposition')?.match(/filename="?([a-z0-9_-]+\.csv)"?(?:;|$)/i)?.[1];
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename ?? 'users.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}
