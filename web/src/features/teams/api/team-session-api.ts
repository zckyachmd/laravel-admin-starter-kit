import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';

export async function selectActiveTeam(teamId: string | null, expectedAccount: string, signal: AbortSignal) {
  const header = { ...await csrfHeaders(signal), 'X-Expected-Account': String(expectedAccount) };
  signal.throwIfAborted();
  const { data, response } = await api.PUT('/api/v1/auth/team', {
    body: { team_id: teamId }, signal, params: { header },
  });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data || data.data.active_team_id !== teamId) throw new InvalidApiResponse();
  return data.data;
}
