import { api } from './client';
import type { operations } from './generated/v1';

type AuthCapabilities = operations['readAuthCapabilities']['responses'][200]['content']['application/json']['data'];

type InboxRealtime = { key: string; path: '/realtime' };

let current: AuthCapabilities & { inbox_realtime?: InboxRealtime } = {
  portal_prefix: '',
  password_recovery: 'off',
  passkey_sign_in: false,
  member_invitation: false,
};

export function authCapabilities(): typeof current {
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
  const realtime: unknown = 'inbox_realtime' in value ? value.inbox_realtime : undefined;
  const inbox_realtime = realtime && typeof realtime === 'object' && 'key' in realtime && 'path' in realtime
    && typeof realtime.key === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(realtime.key) && realtime.path === '/realtime'
    ? { key: realtime.key, path: '/realtime' as const } : undefined;
  current = { ...value, inbox_realtime };
}
