import { workspacePaths } from '@/app/portal-paths';

export const detailTabs = ['summary', 'access', 'security', 'history'] as const;
export type UserDetailTab = typeof detailTabs[number];

export function userDetailHref(userId: number, tab: UserDetailTab = 'summary', returnSearch = '', action?: 'verification' | 'passkeys' | 'totp') {
  const query = new URLSearchParams();
  const previous = new URLSearchParams(returnSearch);
  const locale = previous.get('lang');
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  if (previous.size) query.set('from', previous.toString());
  if (tab !== 'summary') query.set('tab', tab);
  if (action) query.set('action', action);
  return workspacePaths.users + '/' + userId + (query.size ? '?' + query : '');
}

export function userRolesHref(userId: number, locale?: string | null) {
  const query = new URLSearchParams({ user: String(userId) });
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  return workspacePaths.roles + '?' + query;
}
