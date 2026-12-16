import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { api } from '@/lib/api/client';
import { csrfHeaders } from '@/lib/api/csrf';
import { readSession } from './auth-api';

export function showPasskeySignIn() {
  return typeof document !== 'undefined' && window.isSecureContext && 'credentials' in navigator
    && authCapabilities().passkey_sign_in
    && typeof PublicKeyCredential !== 'undefined'
    && typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function'
    && typeof PublicKeyCredential.prototype.toJSON === 'function';
}

export type PasskeySignInPhase = 'preparing' | 'device' | 'verifying';

export async function signInWithPasskey(onPhase?: (phase: PasskeySignInPhase) => void) {
  onPhase?.('preparing');
  const options = await api.POST('/api/v1/auth/passkey-sign-in-options', { params: { header: await csrfHeaders() } });
  if (options.response.status !== 200) throw new ApiHttpError(options.response.status, options.response.headers.get('Retry-After'));
  if (!options.data) throw new InvalidApiResponse();
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options.data.options as unknown as PublicKeyCredentialRequestOptionsJSON);
  onPhase?.('device');
  const credential = await navigator.credentials.get({ publicKey });
  if (!(credential instanceof PublicKeyCredential)) throw new DOMException('Passkey request ended', 'NotAllowedError');
  onPhase?.('verifying');
  const { response } = await api.POST('/api/v1/auth/passkey-sign-in', {
    body: { credential: credential.toJSON() },
    params: { header: await csrfHeaders() },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  return readSession();
}
