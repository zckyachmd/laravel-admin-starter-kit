import { workspacePaths } from '@/app/portal-paths';

export const detailTabs = ['summary', 'security', 'history'] as const;
export type UserDetailTab = typeof detailTabs[number];
export type UserDetailTarget = UserDetailTab | 'teams';

export function userDetailHref(userId: number, tab: UserDetailTarget = 'summary', returnSearch = '') {
  const query = new URLSearchParams();
  const previous = new URLSearchParams(returnSearch);
  const locale = previous.get('lang');
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  if (previous.size) query.set('from', previous.toString());
  if (tab === 'teams') query.set('section', 'teams');
  else if (tab !== 'summary') query.set('tab', tab);
  return workspacePaths.users + '/' + userId + (query.size ? '?' + query : '');
}

export function userRolesHref(userId: number, locale?: string | null) {
  const query = new URLSearchParams({ user: String(userId) });
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  return workspacePaths.roles + '?' + query;
}
