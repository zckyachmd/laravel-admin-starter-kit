import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { sessionConfirmedExpired } from '@/features/auth/api/auth-api';
import { api } from '../../../lib/api/client';

export async function updateProfile(name: string, expectedAccount: string, username?: string | null) {
  try {
    const { response, data } = await api.PATCH('/api/v1/account/profile', {
      body: { name, ...(username === undefined ? {} : { username }) },
      params: { header: { ...await csrfHeaders(), 'X-Expected-Account': String(expectedAccount) } },
    });
    if (response.status === 200) {
      if (!data) throw new InvalidApiResponse();
      return data.data;
    }
    throw new ApiHttpError(response.status);
  } catch (error) {
    // CSRF can reject an expired session before the authentication middleware runs.
    if (error instanceof ApiHttpError && error.status === 419 && await sessionConfirmedExpired()) {
      throw new ApiHttpError(401);
    }
    throw error;
  }
}
