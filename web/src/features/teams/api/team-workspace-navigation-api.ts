import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { operations } from '@/lib/api/generated/v1';

export type ScopedTeamNavigation = operations['readTeamWorkspaceNavigation']['responses'][200]['content']['application/json']['data'];

export async function readTeamWorkspaceNavigation(teamId: string, signal: AbortSignal): Promise<ScopedTeamNavigation> {
  const { data, response } = await api.GET('/api/v1/teams/{team}/workspace-navigation', {
    signal, cache: 'no-store', params: { path: { team: teamId } },
  });
  if (!response.ok) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!data?.data) throw new InvalidApiResponse();
  return data.data;
}
