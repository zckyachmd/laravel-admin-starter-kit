import { requireWorkspaceConnection } from '@/lib/api/session-write-gate';
import { csrfHeaders } from '@/lib/api/csrf';
import { ApiHttpError } from '@/lib/api/errors';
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

export async function writeAccountEmail(
  action: 'request' | 'resend' | 'confirm', accountId: number,
  body: Record<string, string>, signal: AbortSignal,
): Promise<void> {
  requireWorkspaceConnection();
  const response = await fetchWithApiTelemetry(endpoint + '/' + action, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Expected-Account': String(accountId),
      ...await csrfHeaders(signal) },
    body: JSON.stringify(body),
  });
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
