import { csrfHeaders } from '@/features/auth';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';

export async function selectActiveTeam(teamId: number | null, signal: AbortSignal) {
  const { data, response } = await api.PUT('/api/v1/auth/team', {
    body: { team_id: teamId }, signal, params: { header: await csrfHeaders(signal) },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data || data.data.active_team_id !== teamId) throw new InvalidApiResponse();
  return data.data;
}
