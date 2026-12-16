import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';

type ListTeamUsers = operations['listTeamUsers'];
export type TeamDirectoryPage = ListTeamUsers['responses'][200]['content']['application/json'];

export async function listTeamUsers(teamId: number, query: NonNullable<ListTeamUsers['parameters']['query']>, signal: AbortSignal): Promise<TeamDirectoryPage> {
  const { response, data } = await api.GET('/api/v1/teams/{team}/users', {
    signal, params: { path: { team: teamId }, query },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data;
}

export function exportTeamUsersHref(teamId: number, q?: string): string {
  return `/api/v1/teams/${teamId}/users/export${q ? '?q=' + encodeURIComponent(q) : ''}`;
}
