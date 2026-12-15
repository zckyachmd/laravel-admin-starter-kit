import { api } from './client';
import type { operations } from './generated/v1';

type AuthCapabilities = operations['readAuthCapabilities']['responses'][200]['content']['application/json']['data'];

let current: AuthCapabilities = {
  portal_prefix: '',
  password_recovery: 'off',
  passkey_sign_in: false,
  member_invitation: false,
};

export function authCapabilities(): AuthCapabilities {
  return current;
}

export async function loadAuthCapabilities() {
  const { response, data } = await api.GET('/api/v1/auth/capabilities', {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const value = data?.data;
  if (!response.ok || !value || typeof value.portal_prefix !== 'string'
    || (value.portal_prefix !== '' && !/^[a-z][a-z0-9-]*$/.test(value.portal_prefix))
    || ['api', 'up', 'portal-assets'].includes(value.portal_prefix)
    || !['off', 'preview', 'email'].includes(value.password_recovery)
    || typeof value.passkey_sign_in !== 'boolean'
    || typeof value.member_invitation !== 'boolean'
    || (value.remember_session !== undefined && typeof value.remember_session !== 'boolean')) {
    throw new Error('Invalid authentication capabilities');
  }
  current = value;
}
