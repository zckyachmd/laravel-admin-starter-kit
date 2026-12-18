import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, InvalidApiResponse, validationErrorFields } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';
import type { TeamIndexQuery } from '../lib/team-index-query';

export type TeamsPage = operations['listTeams']['responses'][200]['content']['application/json'];
export type IndexTeam = TeamsPage['data'][number];

export async function listTeams(query: TeamIndexQuery, signal: AbortSignal): Promise<TeamsPage> {
  const { data, response } = await api.GET('/api/v1/teams', { params: { query: { ...query, per_page: 25 } }, signal });
  if (response.status !== 200) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!data) throw new InvalidApiResponse();
  return data;
}

export class CreateTeamValidationError extends ApiHttpError {
  constructor(readonly fields: readonly ('name' | 'description')[]) { super(422); }
}

export async function createTeam(accountId: string, body: { name: string; description?: string }, signal: AbortSignal) {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': accountId };
  signal.throwIfAborted();
  const { data, response, error } = await api.POST('/api/v1/teams', { params: { header }, body, signal });
  if (response.status === 422) throw new CreateTeamValidationError(validationErrorFields(error, ['name', 'description']) ?? []);
  if (response.status !== 201) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!data) throw new InvalidApiResponse();
  return data.data;
}
