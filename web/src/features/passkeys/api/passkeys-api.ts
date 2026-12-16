import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { csrfHeaders } from '@/lib/api/csrf';
import { api } from '@/lib/api/client';
import type { operations } from '@/lib/api/generated/v1';

export type AccountPasskey = operations['listAccountPasskeys']['responses'][200]['content']['application/json']['data'][number];

export function browserSupportsPasskeys() {
  return typeof window !== 'undefined' && window.isSecureContext && 'credentials' in navigator
    && typeof PublicKeyCredential !== 'undefined'
    && typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function'
    && typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function'
    && typeof PublicKeyCredential.prototype.toJSON === 'function';
}

export async function listPasskeys(signal: AbortSignal): Promise<AccountPasskey[]> {
  const { data, response } = await api.GET('/api/v1/account/passkeys', { signal });
  if (response.status !== 200) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

export async function enrollPasskey(name: string, password: string, signal: AbortSignal, onDevicePhase?: (phase: 'device' | 'saving') => void) {
  const options = await api.POST('/api/v1/account/passkeys/enrollment-options', {
    body: { password }, signal, params: { header: await csrfHeaders(signal) },
  });
  if (options.response.status !== 200) throw new ApiHttpError(options.response.status);
  if (!options.data) throw new InvalidApiResponse();
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options.data.options as unknown as PublicKeyCredentialCreationOptionsJSON);
  onDevicePhase?.('device');
  const credential = await navigator.credentials.create({ publicKey, signal });
  if (!(credential instanceof PublicKeyCredential)) throw new DOMException('Passkey creation ended', 'NotAllowedError');

  onDevicePhase?.('saving');
  const { response } = await api.POST('/api/v1/account/passkeys', {
    body: { name, credential: credential.toJSON() }, signal, params: { header: await csrfHeaders(signal) },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}

export async function removePasskey(key: number, password: string, signal: AbortSignal) {
  const { response } = await api.DELETE('/api/v1/account/passkeys/{key}', {
    params: { path: { key }, header: await csrfHeaders(signal) }, body: { password }, signal,
  });
  if (response.status !== 204) throw new ApiHttpError(response.status);
}
