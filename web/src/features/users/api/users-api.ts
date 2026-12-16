import { ApiHttpError, InvalidApiResponse, validationErrorFields } from '@/lib/api/errors';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';

import type { TablePageSize } from '@/components/data-table-pager';

type ListUsers = operations['listPortalUsers'];
export type UsersQuery = NonNullable<ListUsers['parameters']['query']> & { pagination?: 'page' | 'cursor'; cursor?: string; per_page?: TablePageSize };
type UsersResult = ListUsers['responses'][200]['content']['application/json'];
export type UsersPage = Omit<UsersResult, 'meta'> & { meta: UsersResult['meta'] & { next_cursor?: string | null; prev_cursor?: string | null } };
export type DirectoryUser = UsersPage['data'][number];
export type DirectoryTeam = NonNullable<DirectoryUser['teams']>[number];

type ListStatusHistory = operations['listPortalUserStatusHistory'];
export type StatusHistoryPage = ListStatusHistory['responses'][200]['content']['application/json'];

export type StatusReason = operations['updatePortalUserStatus']['requestBody']['content']['application/json']['reason'];
const reasonCatalog = { policy: true, security: true, account_recovery: true, account_verification: true, administrative: true, other: true } satisfies Record<StatusReason, true>;
export const statusReasons = Object.keys(reasonCatalog) as StatusReason[];
export const maxReasonLength = 500;
export class InvalidStatusFields extends Error {
  constructor(readonly fields: Array<'status.reason' | 'status.reason_detail'>) { super('Invalid status reason'); }
}
export type ExportFormat = 'csv' | 'xlsx';
type ExportQuery = Pick<UsersQuery, 'q' | 'status' | 'team_id' | 'sort'>;

export const maxPage = 10_000;
export const maxSearchLength = 100;

export function usersQuery(search: URLSearchParams) {
  const q = Array.from(search.get('q')?.trim() ?? '').slice(0, maxSearchLength).join('');
  const status = search.get('status');
  const sort = search.get('sort') === 'name_desc' ? 'name_desc' : undefined;
  const rawTeam = search.get('team_id') ?? '';
  const team = /^[1-9][0-9]*$/.test(rawTeam) ? Number(rawTeam) : 0;
  const rawPage = search.get('page') ?? '';
  const page = /^[0-9]+$/.test(rawPage) ? Number(rawPage) : 1;

  return {
    q: q || undefined,
    status: status === 'active' || status === 'disabled' ? status : undefined,
    page: page >= 1 && page <= maxPage ? page : 1,
    ...(sort ? { sort: sort as 'name_desc' } : {}),
    ...(Number.isSafeInteger(team) && team > 0 ? { team_id: team } : {}),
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

export async function updateUserStatus(id: number, isDisabled: boolean, reason: StatusReason, reasonDetail: string, expectedAccount: number, statusRevision: number, signal?: AbortSignal) {
  try {
    const body = { is_disabled: isDisabled, reason, reason_detail: reasonDetail, status_revision: statusRevision };
    const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(expectedAccount) };
    signal?.throwIfAborted();
    const { response, data, error } = await api.PATCH('/api/v1/users/{user}/status', {
      params: { path: { user: id }, header },
      body, ...(signal ? { signal } : {}),
    });
    if (response.status === 422) {
      const fields = validationErrorFields(error, ['status.reason', 'status.reason_detail'] as const);
      if (fields?.length) throw new InvalidStatusFields(fields);
    }
    if (response.status !== 200) throw new ApiHttpError(response.status);
    if (!data) throw new InvalidApiResponse();
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 419 && !signal?.aborted && await sessionConfirmedExpired(signal)) {
      throw new ApiHttpError(401);
    }
    throw error;
  }
}

export function usersExportUrl({ q, status, team_id, sort }: ExportQuery, format: ExportFormat = 'csv'): string {
  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (status) query.set('status', status);
  if (team_id) query.set('team_id', String(team_id));
  if (sort) query.set('sort', sort);
  if (format !== 'csv') query.set('format', format);
  return query.size ? `/api/v1/users/export?${query}` : '/api/v1/users/export';
}

export async function downloadUsersExport(query: ExportQuery, signal: AbortSignal, format: ExportFormat = 'csv') {
  const mime = format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const response = await fetchWithApiTelemetry(usersExportUrl(query, format), {
    signal,
    credentials: 'same-origin',
    headers: { Accept: mime + ', application/json' },
  });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (response.headers.get('Content-Type')?.toLowerCase().split(';')[0]?.trim() !== mime) throw new InvalidApiResponse();

  const file = await response.blob();
  if (signal.aborted) return;
  const filename = response.headers.get('Content-Disposition')?.match(/filename="?([a-z0-9_-]+\.(?:csv|xlsx))"?(?:;|$)/i)?.[1];
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename?.toLowerCase().endsWith('.' + format) ? filename : 'users.' + format;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}
