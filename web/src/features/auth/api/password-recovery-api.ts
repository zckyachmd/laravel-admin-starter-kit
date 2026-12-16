import { ApiHttpError } from '@/lib/api/errors';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import type { RequestPasswordReset, ResetPassword } from '../password-recovery';

const recoveryRequest = {
  redirect: 'error',
  cache: 'no-store',
  referrerPolicy: 'no-referrer',
} as const;

function responseStatus(error: unknown): { status: 404 | 419 } | { status: 429; retryAfter?: string | null } {
  if (error instanceof ApiHttpError && (error.status === 404 || error.status === 419 || error.status === 429)) {
    return error.status === 429 ? { status: 429 as const, retryAfter: error.retryAfter } : { status: error.status };
  }

  throw new Error('Password recovery request failed.');
}

export const requestPasswordReset: RequestPasswordReset = async (body) => {
  try {
    const { response } = await api.POST('/api/v1/auth/forgot-password', { ...recoveryRequest, body, params: { header: await csrfHeaders() } });
    switch (response.status) {
      case 202: return { status: 202 };
      case 404: case 409: case 419: case 422: return { status: response.status };
      case 429: return { status: 429, retryAfter: response.headers.get('Retry-After') };
      default: throw new Error('Password recovery request failed.');
    }
  } catch (error) {
    return responseStatus(error);
  }
};

export const submitReset: ResetPassword = async (body) => {
  try {
    const { response, error } = await api.POST('/api/v1/auth/reset-password', { ...recoveryRequest, body, params: { header: await csrfHeaders() } });
    switch (response.status) {
      case 422: {
        if (Array.isArray(error?.errors?.password_reused)) return { status: 422, passwordReused: true };
        return { status: 422, passwordPolicy: Array.isArray(error?.errors?.password) ||
          Array.isArray(error?.errors?.password_confirmation) };
      }
      case 204: case 404: case 409: case 419: return { status: response.status };
      case 429: return { status: 429, retryAfter: response.headers.get('Retry-After') };
      default: throw new Error('Password recovery request failed.');
    }
  } catch (error) {
    return responseStatus(error);
  }
};
