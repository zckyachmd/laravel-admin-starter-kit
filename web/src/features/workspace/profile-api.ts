import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';
import { api } from '../../shared/api/client';

export async function updateProfile(name: string) {
  try {
    const { response, data } = await api.PATCH('/api/v1/account/profile', {
      body: { name },
      headers: await csrfHeaders(),
    });
    if (response.status === 200 && data) return data.data;
    throw new IdentityError(response.status);
  } catch (error) {
    // CSRF can reject an expired session before the authentication middleware runs.
    if (error instanceof IdentityError && error.status === 419 && await readSession() === null) {
      throw new IdentityError(401);
    }
    throw error;
  }
}
