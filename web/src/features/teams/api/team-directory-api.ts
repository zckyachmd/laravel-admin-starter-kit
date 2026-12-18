import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { isPublicEntityId } from '@/lib/public-entity-id';
import type { operations } from '@/lib/api/generated/v1';

type ListTeamUsers = operations['listTeamUsers'];
type RosterResponse = ListTeamUsers['responses'][200]['content']['application/json'];
export type TeamDirectoryPage = RosterResponse & { meta: RosterResponse['meta'] & { can_export_xlsx?: boolean } };
export type TeamRosterMember = TeamDirectoryPage['data'][number];

export async function listTeamUsers(teamId: string, query: NonNullable<ListTeamUsers['parameters']['query']>, signal: AbortSignal): Promise<TeamDirectoryPage> {
  const { response, data } = await api.GET('/api/v1/teams/{team}/users', {
    signal, params: { path: { team: teamId }, query },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export function exportTeamUsersHref(teamId: string, filters: { q?: string; status?: string; role?: string; sort?: string }, format: 'csv' | 'xlsx'): string {
  const params = new URLSearchParams({ format });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return `/api/v1/teams/${teamId}/users/export?${params}`;
}

export async function readTeamRosterPresence(teamId: string, accountId: string, ids: string[], signal: AbortSignal) {
  if (!isPublicEntityId(teamId) || !isPublicEntityId(accountId) || ids.length < 1 || ids.length > 50 ||
      !ids.every(isPublicEntityId) || new Set(ids).size !== ids.length) throw new InvalidApiResponse();
  const { response, data } = await api.GET('/api/v1/teams/{team}/users/presence', {
    signal, cache: 'no-store', params: { path: { team: teamId }, query: { 'ids[]': ids }, header: { 'X-Expected-Account': accountId } },
  });
  if (!response.ok) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!Array.isArray(data?.data)) throw new InvalidApiResponse();
  const requested = new Set(ids);
  return data.data.filter((row) => isPublicEntityId(row?.id) && requested.has(row.id));
}
