import { rememberPublicAppName } from '@/lib/public-brand';
import { defaultDisplayTimeZone, parseDisplayTimeZone } from '@/lib/time-zone';
import { api } from './client';
import { ApiHttpError } from './errors';
import type { operations } from './generated/v1';

type AuthCapabilities = operations['readAuthCapabilities']['responses'][200]['content']['application/json']['data'];

let current: AuthCapabilities = {
  portal_prefix: '',
  app_name: 'Portal',
  display_timezone: defaultDisplayTimeZone,
  password_recovery: 'off',
  passkey_sign_in: false,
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
  if (!response.ok) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
  if (!value || typeof value.portal_prefix !== 'string'
    || (value.portal_prefix !== '' && !/^[a-z][a-z0-9-]*$/.test(value.portal_prefix))
    || ['api', 'up', 'portal-assets'].includes(value.portal_prefix)
    || !['off', 'email'].includes(value.password_recovery)
    || typeof value.passkey_sign_in !== 'boolean'
    || (value.remember_session !== undefined && typeof value.remember_session !== 'boolean')) {
    throw new Error('Invalid authentication capabilities');
  }
  const candidate: unknown = 'realtime' in value ? value.realtime : undefined;
  const realtime = candidate && typeof candidate === 'object' && 'key' in candidate && 'path' in candidate
    && typeof candidate.key === 'string' && /^[a-zA-Z0-9_-]{16,64}$/.test(candidate.key) && candidate.path === '/realtime'
    ? { key: candidate.key, path: '/realtime' as const } : undefined;
  const configuredName: unknown = value.app_name;
  const app_name = typeof configuredName === 'string' && configuredName.trim() !== ''
    && configuredName.length <= 120 ? configuredName : 'Portal';
  rememberPublicAppName(configuredName);
  const release: unknown = value.app_version;
  const app_version = typeof release === 'string' && release.length <= 48
    && /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*)?$/.test(release)
    && release === release.trim() ? release : undefined;
  const display_timezone = parseDisplayTimeZone(value.display_timezone) ?? defaultDisplayTimeZone;
  const { portal_prefix, password_recovery, passkey_sign_in, remember_session } = value;
  const directory_presence = realtime !== undefined && 'directory_presence' in value && value.directory_presence === true;
  current = { ...(directory_presence ? { directory_presence: true } : {}), portal_prefix, app_name, password_recovery, passkey_sign_in, remember_session, realtime, app_version, display_timezone, ...(value.registration === true ? { registration: true } : {}) };
}
