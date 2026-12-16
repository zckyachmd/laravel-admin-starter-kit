import { validationErrorFields } from '@/lib/api/errors';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';

const request = { cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error' } as const;
type Registration = { name: string; email: string; password: string; password_confirmation: string };
export async function registerAccount(body: Registration) {
  const { response, error } = await api.POST('/api/v1/auth/register', { ...request, body, params: { header: await csrfHeaders() } });
  const fields = response.status === 422
    ? validationErrorFields(error, ['name', 'email', 'password', 'password_confirmation'] as const) ?? []
    : [];
  return { status: response.status, fields };
}

let proof: string | null | undefined;
export function consumeRegistrationFragment(path: string) {
  if (window.location.pathname.replace(/\/$/, '') !== path) return;
  const values = new URLSearchParams(window.location.hash.slice(1)).getAll('verify-registration');
  if (!values.length) return;
  proof = values.length === 1 && /^[a-f0-9]{64}$/.test(values[0] ?? '') ? values[0] : null;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
}

let confirmation: Promise<boolean> | undefined;
export function pendingRegistrationConfirmation() { return proof !== undefined || confirmation !== undefined; }
export function clearRegistrationConfirmation() { proof = undefined; confirmation = undefined; }
export function verifyRegistration() {
  if (!confirmation) {
    const token = proof;
    proof = undefined;
    confirmation = token
      ? csrfHeaders().then(async (header) => {
        const { response } = await api.POST('/api/v1/auth/registration-email/confirm', {
          ...request, body: { token }, params: { header },
        });
        return response.status === 204;
      }).catch(() => false)
      : Promise.resolve(false);
  }
  return confirmation;
}

export async function canResendRegistration(signal: AbortSignal) {
  const { response } = await api.GET('/api/v1/auth/registration-email', { ...request, signal });
  return response.status === 204 ? 'available' : response.status === 503 ? 'unavailable' : null;
}

export async function resendRegistration() {
  const { response } = await api.POST('/api/v1/auth/registration-email/resend', {
    ...request, headers: { 'Content-Type': 'application/json' }, params: { header: await csrfHeaders() },
  });
  return response.status === 204;
}
