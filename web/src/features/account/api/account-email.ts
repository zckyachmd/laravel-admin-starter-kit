import { requireWorkspaceConnection } from '@/lib/api/session-write-gate';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError, validationErrorFields } from '@/lib/api/errors';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';

type EmailStatus = { email: string; status: 'verified' | 'unverified' | 'pending'; pending_email: string | null; pending_expired: boolean; can_deliver: boolean };
const endpoint = '/api/v1/account/email';

export async function readAccountEmail(signal: AbortSignal): Promise<EmailStatus> {
  const response = await fetchWithApiTelemetry(endpoint, { signal, credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'application/json' } });
  if (!response.ok) throw new ApiHttpError(response.status);
  const { data } = await response.json() as { data: EmailStatus };
  return data;
}

export class AccountEmailValidationError extends ApiHttpError {
  constructor(readonly fields: Array<'email' | 'current_password'>) { super(422); }
}

export async function writeAccountEmail(
  action: 'request' | 'resend' | 'confirm', accountId: string,
  body: Record<string, string>, signal: AbortSignal,
): Promise<void> {
  requireWorkspaceConnection();
  const response = await fetchWithApiTelemetry(endpoint + '/' + action, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Expected-Account': String(accountId),
      ...await csrfHeaders(signal) },
    body: JSON.stringify(body),
  });
  if (action === 'request' && response.status === 422) {
    const content: unknown = await response.json().catch(() => null);
    const fields = validationErrorFields(content, ['email', 'current_password'] as const);
    // Wrong current password is a plain Laravel JSON 422 without an errors bag.
    const passwordRejected = content && typeof content === 'object' && 'message' in content && !('errors' in content);
    throw new AccountEmailValidationError(fields ?? (passwordRejected ? ['current_password'] : []));
  }
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

let proof: string | undefined;
let linkOpened = false;

export function consumeAccountEmailFragment(path: string) {
  if (window.location.pathname.replace(/\/$/, '') !== path || !window.location.hash) return;
  const values = new URLSearchParams(window.location.hash.slice(1)).getAll('verify-email');
  if (!values.length) return;
  linkOpened = true;
  proof = values.length === 1 && /^[a-f0-9]{64}$/.test(values[0] ?? '') ? values[0] : undefined;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
}

export function hasAccountEmailLink() { return linkOpened; }

export function takeAccountEmailLink() {
  const link = { opened: linkOpened, token: proof };
  linkOpened = false;
  proof = undefined;
  return link;
}
