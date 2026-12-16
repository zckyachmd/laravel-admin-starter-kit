import { parseLocale } from '@/locales';

export function invitationToken(hash: string): string | undefined {
  const [token, ...duplicates] = new URLSearchParams(hash.slice(1)).getAll('token');
  return token && !duplicates.length && /^[0-9a-f]{64}$/.test(token) ? token : undefined;
}

export function consumeInvitationLocation(location: Pick<Location, 'pathname' | 'search' | 'hash'>, history: Pick<History, 'state' | 'replaceState'>, path: string) {
  if (location.pathname.replace(/\/$/, '') !== path) return undefined;
  const token = invitationToken(location.hash);
  const language = parseLocale(new URLSearchParams(location.search).get('lang'));
  const search = language ? `?lang=${language}` : '';
  if (location.hash || location.search !== search) history.replaceState(history.state, '', location.pathname + search);
  return token;
}
