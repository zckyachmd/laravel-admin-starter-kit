import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/generated/v1';

export type Preferences = components['schemas']['AccountPreferences'];

const endpoint = '/api/v1/account/preferences';

export async function readPreferences(signal: AbortSignal) {
  const { response, data } = await api.GET(endpoint, { signal });
  if (response.status === 200 && data) return data.data;
  throw new IdentityError(response.status);
}

export async function savePreferences(preferences: Preferences, signal: AbortSignal) {
  try {
    const headers = await csrfHeaders(signal);
    signal.throwIfAborted();
    const { response, data } = await api.PUT(endpoint, { signal, headers, body: preferences });
    if (response.status === 200 && data) return data.data;
    throw new IdentityError(response.status);
  } catch (error) {
    if (!signal.aborted && error instanceof IdentityError && error.status === 419 && await readSession(signal) === null) {
      throw new IdentityError(401);
    }
    throw error;
  }
}
