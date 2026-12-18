import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';

export type TeamOwnership = operations['readTeamOwnershipTransfer']['responses'][200]['content']['application/json']['data'];
type Request = operations['requestTeamOwnershipTransfer']['requestBody']['content']['application/json'];
type Proof = operations['acceptTeamOwnershipTransfer']['requestBody']['content']['application/json'];

async function ownershipHeaders(accountId: string, signal: AbortSignal) {
  return { ...await csrfHeaders(signal), 'X-Expected-Account': accountId };
}

export async function readTeamOwnership(teamId: string, signal: AbortSignal) {
  const { data, response } = await api.GET('/api/v1/teams/{team}/ownership-transfer', { signal, params: { path: { team: teamId } } });
  if (!response.ok) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!data?.data) throw new InvalidApiResponse();
  return data.data;
}

export async function requestTeamOwnership(teamId: string, accountId: string, body: Request, signal: AbortSignal) {
  const header = await ownershipHeaders(accountId, signal);
  signal.throwIfAborted();
  const { data, response } = await api.POST('/api/v1/teams/{team}/ownership-transfer', { body, signal, params: { header, path: { team: teamId } } });
  if (response.status !== 201) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!data?.data) throw new InvalidApiResponse();
  return data.data;
}

export async function acceptTeamOwnership(teamId: string, accountId: string, transfer: string, body: Proof, signal: AbortSignal) {
  const header = await ownershipHeaders(accountId, signal);
  signal.throwIfAborted();
  const { response } = await api.POST('/api/v1/teams/{team}/ownership-transfer/{transfer}/accept',
    { body, signal, params: { header, path: { team: teamId, transfer } } });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}
