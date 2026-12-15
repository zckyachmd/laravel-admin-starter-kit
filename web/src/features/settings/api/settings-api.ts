import { csrfHeaders, IdentityError, readSession } from '@/features/auth';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';

export type PortalSettings = operations['readPortalSettings']['responses'][200]['content']['application/json']['data'];
type UpdateSettings = operations['updatePortalSettings']['requestBody']['content']['application/json'];

export class SettingsWriteError extends IdentityError {
  constructor(status: number, readonly field?: 'password' | 'totp_code') {
    super(status);
  }
}

export async function readPortalSettings(signal: AbortSignal): Promise<PortalSettings> {
  const { response, data } = await api.GET('/api/v1/settings', { signal });
  if (response.status !== 200 || !data) throw new IdentityError(response.status);
  return data.data;
}

export async function updatePortalSettings(body: UpdateSettings, signal: AbortSignal): Promise<PortalSettings> {
  try {
    const header = await csrfHeaders(signal);
    const { response, data, error } = await api.PATCH('/api/v1/settings', { params: { header }, body, signal });
    if (response.status === 200 && data) return data.data;
    if (response.status === 422 && error && 'errors' in error) {
      const field = (['totp_code', 'password'] as const).find((key) => error.errors?.[key]);
      throw new SettingsWriteError(422, field);
    }
    throw new SettingsWriteError(response.status);
  } catch (error) {
    if (error instanceof IdentityError && error.status === 419 && !signal.aborted && await readSession(signal) === null) {
      throw new SettingsWriteError(401);
    }
    throw error;
  }
}
