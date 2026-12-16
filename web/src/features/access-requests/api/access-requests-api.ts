import { csrfHeaders } from '@/features/auth';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { components, operations } from '@/lib/api/generated/v1';

export type OwnRequestResponse = operations['readOwnAccessRequest']['responses'][200]['content']['application/json'];
export type OwnAccessRequest = NonNullable<OwnRequestResponse['data']>;
export type TeamTarget = components['schemas']['TeamIdentity'];
export type TeamTargetPage = operations['listAccessRequestTeams']['responses'][200]['content']['application/json'];
export type AccessRequestStatus = OwnAccessRequest['status'];
export type AccessRequestPage = operations['listAccessRequests']['responses'][200]['content']['application/json']
  | operations['listTeamAccessRequests']['responses'][200]['content']['application/json'];

export async function readOwnAccessRequest(signal: AbortSignal) {
  const { data, response } = await api.GET('/api/v1/auth/access-request', { signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function submitOwnAccessRequest(reason: string, signal: AbortSignal, teams: number[] = []) {
  const { data, response } = await api.POST('/api/v1/auth/access-request', {
    body: { reason, ...(teams.length > 0 ? { team_ids: teams } : {}) }, signal, params: { header: await csrfHeaders(signal) },
  });
  if (response.status !== 201) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function listAccessRequestTeams(query: string, page: number, signal: AbortSignal): Promise<TeamTargetPage> {
  const { data, response } = await api.GET('/api/v1/auth/access-request/teams', {
    signal, params: { query: { page, ...(query ? { q: query } : {}) } },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function listAccessRequests(status: AccessRequestStatus, page: number, signal: AbortSignal, teamId?: number) {
  const query = { status, page };
  const { data, response } = teamId === undefined
    ? await api.GET('/api/v1/access-requests', { signal, params: { query } })
    : await api.GET('/api/v1/teams/{team}/access-requests', { signal, params: { path: { team: teamId }, query } });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function resolveAccessRequest(accessRequest: number, signal: AbortSignal, teamId?: number) {
  const header = await csrfHeaders(signal);
  const { response } = teamId === undefined
    ? await api.POST('/api/v1/access-requests/{accessRequest}/resolve', { signal, params: { path: { accessRequest }, header } })
    : await api.POST('/api/v1/teams/{team}/access-requests/{accessRequest}/resolve', {
      signal, params: { path: { team: teamId, accessRequest }, header },
    });
  if (response.status !== 200) throw new ApiHttpError(response.status);
}
