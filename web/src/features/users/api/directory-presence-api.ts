import { isPublicEntityId } from '@/lib/public-entity-id';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import type { PresenceRecord } from '../lib/directory-presence-store';

export async function readDirectoryPresence(accountId: string, ids: string[], signal: AbortSignal): Promise<PresenceRecord[]> {
  if (!isPublicEntityId(accountId) || ids.length === 0 || ids.length > 50 || !ids.every(isPublicEntityId) || new Set(ids).size !== ids.length) {
    throw new InvalidApiResponse();
  }
  const { response, data } = await api.GET('/api/v1/users/presence', {
    signal, cache: 'no-store',
    params: { query: { 'ids[]': ids }, header: { 'X-Expected-Account': String(accountId) } },
  });
  if (!response.ok) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!Array.isArray(data?.data)) throw new InvalidApiResponse();
  const requested = new Set(ids);
  return data.data.filter((row) => isPublicEntityId(row?.id) && requested.has(row.id));
}
