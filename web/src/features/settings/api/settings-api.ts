import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';

export type InstanceSettings = operations['readPortalSettings']['responses'][200]['content']['application/json']['data'];
type UpdateSettings = operations['updatePortalSettings']['requestBody']['content']['application/json'];

export class SettingsWriteError extends ApiHttpError {
  constructor(status: number, readonly field?: 'password' | 'totp_code') {
    super(status);
  }
}

export async function readInstanceSettings(signal: AbortSignal): Promise<InstanceSettings> {
  const { response, data } = await api.GET('/api/v1/settings', { signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export async function updateInstanceSettings(body: UpdateSettings, signal: AbortSignal): Promise<InstanceSettings> {
  try {
    const header = await csrfHeaders(signal);
    const { response, data, error } = await api.PATCH('/api/v1/settings', { params: { header }, body, signal });
    if (response.status === 200) {
      if (!data) throw new InvalidApiResponse();
      return data.data;
    }
    if (response.status === 422 && error && 'errors' in error) {
      const field = (['totp_code', 'password'] as const).find((key) => error.errors?.[key]);
      throw new SettingsWriteError(422, field);
    }
    throw new SettingsWriteError(response.status);
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 419 && !signal.aborted && await sessionConfirmedExpired(signal)) {
      throw new SettingsWriteError(401);
    }
    throw error;
  }
}
