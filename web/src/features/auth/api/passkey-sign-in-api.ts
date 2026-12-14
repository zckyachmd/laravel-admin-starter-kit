import { api } from '@/lib/api/client';
import { csrfHeaders, IdentityError, readSession } from './auth-api';

export function showPasskeySignIn() {
  return typeof document !== 'undefined' && window.isSecureContext && 'credentials' in navigator
    && document.querySelector('meta[name="passkey-sign-in"]')?.getAttribute('content') === 'enabled'
    && typeof PublicKeyCredential !== 'undefined'
    && typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function'
    && typeof PublicKeyCredential.prototype.toJSON === 'function';
}

export async function signInWithPasskey() {
  const options = await api.POST('/api/v1/auth/passkey-sign-in-options', { headers: await csrfHeaders() });
  if (options.response.status !== 200 || !options.data) throw new IdentityError(options.response.status);
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options.data.options as unknown as PublicKeyCredentialRequestOptionsJSON);
  const credential = await navigator.credentials.get({ publicKey });
  if (!(credential instanceof PublicKeyCredential)) throw new DOMException('Passkey request ended', 'NotAllowedError');
  const { response } = await api.POST('/api/v1/auth/passkey-sign-in', {
    body: { credential: credential.toJSON() },
    headers: await csrfHeaders(),
  });
  if (response.status !== 204) throw new IdentityError(response.status);
  return readSession();
}
