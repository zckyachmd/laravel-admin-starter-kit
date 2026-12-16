import { ApiHttpError } from '@/lib/api/errors';
import { api } from '../../../lib/api/client';
import type { operations } from '../../../lib/api/generated/v1';
import { csrfHeaders } from '@/lib/api/csrf';
import { readSession } from '@/features/auth/api/auth-api';

type PasswordChange = operations['changeAccountPassword']['requestBody']['content']['application/json'];

export function passwordError({ current_password, password, password_confirmation }: PasswordChange) {
  if (!current_password) return 'currentRequired';
  if ([...password].length < 8) return 'tooShort';
  if (new TextEncoder().encode(password).length > 72) return 'tooLong';
  if (password.includes('\0')) return 'invalidFormat';
  if (password === current_password) return 'unchanged';
  if (password !== password_confirmation) return 'mismatch';
}

export async function changePassword(body: PasswordChange) {
  try {
    const { response } = await api.PUT('/api/v1/account/password', {
      body,
      params: { header: await csrfHeaders() },
    });
    if (response.status !== 204) throw new ApiHttpError(response.status);
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 419 && await readSession() === null) {
      throw new ApiHttpError(401);
    }
    throw error;
  }
}
