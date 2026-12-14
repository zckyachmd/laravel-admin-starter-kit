import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';
import type { AuthLocale } from '../auth/auth-copy';

export type Preferences = { locale: AuthLocale; theme: 'system' | 'light' | 'dark' };

const endpoint = '/api/v1/account/preferences';

// Switch to the shared generated client once the preferences paths land.
async function requestPreferences(options: RequestInit): Promise<Preferences> {
  const response = await fetch(endpoint, {
    ...options,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...options.headers },
  });
  if (response.status !== 200) throw new IdentityError(response.status);
  const { data } = await response.json() as { data: Preferences };
  return data;
}

export function readPreferences(signal: AbortSignal) {
  return requestPreferences({ signal });
}

export async function savePreferences(preferences: Preferences, signal: AbortSignal) {
  try {
    const headers = await csrfHeaders(signal);
    signal.throwIfAborted();
    return await requestPreferences({
      method: 'PUT',
      signal,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(preferences),
    });
  } catch (error) {
    if (!signal.aborted && error instanceof IdentityError && error.status === 419 && await readSession(signal) === null) {
      throw new IdentityError(401);
    }
    throw error;
  }
}
