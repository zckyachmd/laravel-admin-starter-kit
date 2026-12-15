import { csrfHeaders } from '@/features/auth';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';

type OwnRequestResponse = operations['readOwnAccessRequest']['responses'][200]['content']['application/json'];
export type OwnAccessRequest = NonNullable<OwnRequestResponse['data']>;
export type AccessRequestStatus = OwnAccessRequest['status'];
export type AccessRequestPage = operations['listAccessRequests']['responses'][200]['content']['application/json'];

export async function readOwnAccessRequest(signal: AbortSignal) {
  const { data, response } = await api.GET('/api/v1/auth/access-request', { signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export async function submitOwnAccessRequest(reason: string, signal: AbortSignal) {
  const { data, response } = await api.POST('/api/v1/auth/access-request', {
    body: { reason }, signal, params: { header: await csrfHeaders(signal) },
  });
  if (response.status !== 201) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export async function listAccessRequests(status: AccessRequestStatus, page: number, signal: AbortSignal) {
  const { data, response } = await api.GET('/api/v1/access-requests', { signal, params: { query: { status, page } } });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function resolveAccessRequest(accessRequest: number, signal: AbortSignal) {
  const { response } = await api.POST('/api/v1/access-requests/{accessRequest}/resolve', {
    signal, params: { path: { accessRequest }, header: await csrfHeaders(signal) },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
}
