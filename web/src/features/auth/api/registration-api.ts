import { ApiHttpError, validationErrorFields } from '@/lib/api/errors';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';

const request = { cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error' } as const;
type Registration = { name: string; email: string; password: string; password_confirmation: string };
function responseFailure(response: Response) {
  return new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export async function registerAccount(body: Registration) {
  const { response, error } = await api.POST('/api/v1/auth/register', { ...request, body, params: { header: await csrfHeaders() } });
  if (response.status !== 202 && response.status !== 422) throw responseFailure(response);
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

type VerificationResult = 'verified' | 'invalid' | 'session' | 'limited' | 'offline' | 'unavailable';

function verificationFailure(error: unknown): VerificationResult {
  if (error instanceof ApiHttpError) {
    if (error.status === 429) return 'limited';
    if ([401, 403, 419].includes(error.status)) return 'session';
    if ([404, 409, 422].includes(error.status)) return 'invalid';
    return 'unavailable';
  }
  return navigator.onLine === false ? 'offline' : 'unavailable';
}

let confirmation: Promise<VerificationResult> | undefined;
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
        if (response.status !== 204) throw responseFailure(response);
        return 'verified' as const;
      }).catch(verificationFailure)
      : Promise.resolve('invalid');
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
  if (response.status !== 204) throw responseFailure(response);
}
