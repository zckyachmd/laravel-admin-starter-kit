import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';

export type OwnRequestResponse = operations['readOwnAccessRequest']['responses'][200]['content']['application/json'];
export type OwnAccessRequest = NonNullable<OwnRequestResponse['data']>;
export type TeamTargetPage = operations['listAccessRequestTeams']['responses'][200]['content']['application/json'];
export type TeamTarget = TeamTargetPage['data'][number];
export type AccessRequestStatus = OwnAccessRequest['status'];
export type AccessRequestPage = operations['listAccessRequests']['responses'][200]['content']['application/json']
  | operations['listTeamAccessRequests']['responses'][200]['content']['application/json'];

export async function readOwnAccessRequest(signal: AbortSignal) {
  const { data, response } = await api.GET('/api/v1/auth/access-request', { signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function submitOwnAccessRequest(reason: string, signal: AbortSignal, teams: string[] = []) {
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

export async function listAccessRequests(status: AccessRequestStatus, page: number, signal: AbortSignal, teamId?: string) {
  const query = { status, page };
  const { data, response } = teamId === undefined
    ? await api.GET('/api/v1/access-requests', { signal, params: { query } })
    : await api.GET('/api/v1/teams/{team}/access-requests', { signal, params: { path: { team: teamId }, query } });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function resolveAccessRequest(accessRequest: number, expectedAccount: string, signal: AbortSignal, teamId?: string) {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(expectedAccount) };
  signal.throwIfAborted();
  const { response } = teamId === undefined
    ? await api.POST('/api/v1/access-requests/{accessRequest}/resolve', { signal, params: { path: { accessRequest }, header } })
    : await api.POST('/api/v1/teams/{team}/access-requests/{accessRequest}/resolve', {
      signal, params: { path: { team: teamId, accessRequest }, header },
    });
  if (response.status !== 200) throw new ApiHttpError(response.status);
}

export type TeamAccessRequestPage = operations['listTeamAccessRequests']['responses'][200]['content']['application/json'];
export type TeamRequestDecision = operations['decideTeamAccessRequest']['requestBody']['content']['application/json'];

export async function readTeamAccessRequests(teamId: string, status: AccessRequestStatus, page: number, signal: AbortSignal): Promise<TeamAccessRequestPage> {
  const { data, response } = await api.GET('/api/v1/teams/{team}/access-requests', {
    signal, params: { path: { team: teamId }, query: { status, page } },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export async function decideTeamAccessRequest(team: string, accessRequest: number, account: string, body: TeamRequestDecision, signal: AbortSignal) {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': account };
  signal.throwIfAborted();
  const { response } = await api.POST('/api/v1/teams/{team}/access-requests/{accessRequest}/decision', {
    body, signal, params: { header, path: { team, accessRequest } },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
}
