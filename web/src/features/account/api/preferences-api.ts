import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { api } from '../../../lib/api/client';
import type { components } from '../../../lib/api/generated/v1';

export type Preferences = components['schemas']['AccountPreferences'];
export type PreferenceChanges = components['schemas']['UpdateAccountPreferences'];

const endpoint = '/api/v1/account/preferences';

export async function readPreferences(expectedAccount: number, signal: AbortSignal) {
  const { response, data } = await api.GET(endpoint, { signal, params: { header: { 'X-Expected-Account': String(expectedAccount) } } });
  if (response.status === 200) {
    if (!data) throw new InvalidApiResponse();
    return data.data;
  }
  throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export async function savePreferences(
  changes: PreferenceChanges,
  expectedAccount: number,
  signal: AbortSignal,
) {
  try {
    const headers = { ...await csrfHeaders(signal), 'X-Expected-Account': String(expectedAccount) };
    signal.throwIfAborted();
    const { response, data } = await api.PUT(endpoint, { signal, params: { header: headers }, body: changes });
    if (response.status === 200) {
      if (!data) throw new InvalidApiResponse();
      return data.data;
    }
    throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  } catch (error) {
    if (!signal.aborted && error instanceof ApiHttpError && error.status === 419 && await sessionConfirmedExpired(signal)) {
      throw new ApiHttpError(401);
    }
    throw error;
  }
}
