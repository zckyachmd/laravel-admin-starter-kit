import { isPublicEntityId } from '@/lib/public-entity-id';
import { ApiHttpError, InvalidApiResponse, validationErrorFields } from '@/lib/api/errors';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { csrfHeaders } from '@/lib/api/csrf';
import { readDirectorySort } from '../lib/directory-sort';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';

type ListUsers = operations['listPortalUsers'];
export type UsersQuery = NonNullable<ListUsers['parameters']['query']>;
export type DirectoryRole = NonNullable<UsersQuery['role']>;
export const directoryRoles = ['super-admin', 'app-admin', 'admin', 'user'] as const satisfies readonly DirectoryRole[];
export function parseDirectoryRole(value: string | null): DirectoryRole | undefined {
  return directoryRoles.find((role) => role === value);
}
export type UsersPage = ListUsers['responses'][200]['content']['application/json'];
export type DirectoryUser = UsersPage['data'][number];
export type PresenceObservation = NonNullable<DirectoryUser['presence']>;
export type DirectoryTeam = NonNullable<DirectoryUser['teams']>[number];

export type StatusReason = operations['updatePortalUserStatus']['requestBody']['content']['application/json']['reason'];
const reasonCatalog = { policy: true, security: true, account_recovery: true, account_verification: true, administrative: true, other: true } satisfies Record<StatusReason, true>;
export const statusReasons = Object.keys(reasonCatalog) as StatusReason[];
export const maxReasonLength = 500;
export class InvalidStatusFields extends Error {
  constructor(readonly fields: Array<'status.reason' | 'status.reason_detail'>) { super('Invalid status reason'); }
}

export const maxPage = 10_000;
export const maxSearchLength = 100;

export function usersQuery(search: URLSearchParams) {
  const q = Array.from(search.get('q')?.trim() ?? '').slice(0, maxSearchLength).join('');
  const status = search.get('status');
  const role = parseDirectoryRole(search.get('role'));
  const sort = readDirectorySort(search.get('sort'));
  const rawTeam = search.get('team_id') ?? '';
  const team = isPublicEntityId(rawTeam) ? rawTeam : undefined;
  const rawPage = search.get('page') ?? '';
  const page = /^[0-9]+$/.test(rawPage) ? Number(rawPage) : 1;

  return {
    q: q || undefined,
    ...(role ? { role } : {}),
    status: status === 'active' || status === 'disabled' ? status : undefined,
    page: page >= 1 && page <= maxPage ? page : 1,
    ...(sort ? { sort } : {}),
    ...(team ? { team_id: team } : {}),
  } satisfies UsersQuery;
}

export class DirectoryRateLimitError extends ApiHttpError {
  readonly retryAt: number;

  constructor(retryAfter: string | null) {
    super(429, retryAfter);
    const deadline = retryAfterTime(this);
    this.retryAt = Number.isFinite(deadline) ? deadline : 0;
  }
}

export async function listUsers(query: UsersQuery, signal: AbortSignal): Promise<UsersPage> {
  const { response, data } = await api.GET('/api/v1/users', { params: { query }, signal });
  if (response.status === 429) throw new DirectoryRateLimitError(response.headers.get('Retry-After'));
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function readUser(id: string, signal: AbortSignal) {
  const { response, data } = await api.GET('/api/v1/users/{user}', { params: { path: { user: id } }, signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (data?.data?.id !== id || typeof data.data.name !== 'string') throw new InvalidApiResponse();
  return data.data;
}

export type UserHistoryPage = operations['listPortalUserHistory']['responses'][200]['content']['application/json'];

export async function listUserHistory(userId: string, cursor: string | undefined, signal: AbortSignal): Promise<UserHistoryPage> {
  const { response, data } = await api.GET('/api/v1/users/{user}/history', {
    params: { path: { user: userId }, query: cursor ? { cursor } : undefined },
    signal,
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data || !Array.isArray(data.data) || (data.meta?.next_cursor !== null && typeof data.meta?.next_cursor !== 'string')) {
    throw new InvalidApiResponse();
  }
  return data;
}

export async function updateUserStatus(id: string, isDisabled: boolean, reason: StatusReason, reasonDetail: string, expectedAccount: string, statusRevision: number, signal?: AbortSignal) {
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
