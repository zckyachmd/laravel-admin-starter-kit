import { csrfHeaders, IdentityError } from './auth-api';
import type { RequestPasswordReset, ResetPassword, ResetPasswordInput } from '../password-recovery';

async function sendRecovery(path: 'forgot-password' | 'reset-password', body: { email: string } | ResetPasswordInput) {
  const headers = await csrfHeaders();
  return fetch('/api/v1/auth/' + path, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
}

function responseStatus(error: unknown) {
  if (error instanceof IdentityError && (error.status === 404 || error.status === 419 || error.status === 429)) {
    return error.status;
  }

  throw new Error('Password recovery request failed.');
}

export const requestPasswordReset: RequestPasswordReset = async (body) => {
  try {
    const response = await sendRecovery('forgot-password', body);
    switch (response.status) {
      case 202: return { status: 202 };
      case 404: case 409: case 419: case 422: case 429: return { status: response.status };
      default: throw new Error('Password recovery request failed.');
    }
  } catch (error) {
    return { status: responseStatus(error) };
  }
};

export const submitReset: ResetPassword = async (body) => {
  try {
    const response = await sendRecovery('reset-password', body);
    switch (response.status) {
      case 422: {
        const failure = await response.json() as { errors?: { password?: unknown; password_confirmation?: unknown } };
        return { status: 422, passwordPolicy: Array.isArray(failure.errors?.password) ||
          Array.isArray(failure.errors?.password_confirmation) };
      }
      case 204: case 404: case 409: case 419: case 429: return { status: response.status };
      default: throw new Error('Password recovery request failed.');
    }
  } catch (error) {
    return { status: responseStatus(error) };
  }
};
