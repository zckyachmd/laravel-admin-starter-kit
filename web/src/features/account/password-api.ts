import { api } from '../../shared/api/client';
import type { operations } from '../../shared/api/generated/v1';
import { csrfHeaders, IdentityError, readSession } from '../auth/auth-api';

type PasswordChange = operations['changeAccountPassword']['requestBody']['content']['application/json'];

export function passwordError({ current_password, password, password_confirmation }: PasswordChange) {
  if (!current_password) return 'currentRequired';
  if ([...password].length < 16 || new TextEncoder().encode(password).length > 72 || password.includes('\0')) {
    return 'policy';
  }
  if (password === current_password) return 'unchanged';
  if (password !== password_confirmation) return 'mismatch';
}

export async function changePassword(body: PasswordChange) {
  try {
    const { response } = await api.PUT('/api/v1/account/password', {
      body,
      headers: await csrfHeaders(),
    });
    if (response.status !== 204) throw new IdentityError(response.status);
  } catch (error) {
    if (error instanceof IdentityError && error.status === 419 && await readSession() === null) {
      throw new IdentityError(401);
    }
    throw error;
  }
}
