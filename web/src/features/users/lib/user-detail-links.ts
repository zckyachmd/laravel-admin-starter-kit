import { linkOptions } from '@tanstack/react-router';
import { maxSearchLength } from '../api/users-api';
import { directoryColumnsParam, readDirectoryColumns, writeDirectoryColumns } from './directory-columns';

export const detailTabs = ['summary', 'security', 'history'] as const;
export type UserDetailTab = typeof detailTabs[number];
export type UserDetailTarget = UserDetailTab | 'teams';

const directoryKeys = new Set(['q', 'status', 'team_id', 'role', 'sort', 'page', 'per_page', 'view', 'lang', directoryColumnsParam]);
const keepScroll = { resetScroll: false, hashScrollIntoView: false } as const;

function rawSearch(query: URLSearchParams) {
  return query.size > 0 ? { portalQuery: '?' + query.toString() } : {};
}

export function directoryReturnSearch(from: string, locale: string | null) {
  const previous = new URLSearchParams(from);
  for (const key of Array.from(previous.keys())) {
    if (!directoryKeys.has(key)) previous.delete(key);
  }
  writeDirectoryColumns(previous, readDirectoryColumns(previous));
  if (locale === 'id' || locale === 'en') previous.set('lang', locale);
  return previous;
}

export function userDetailLink(userId: string, tab: UserDetailTarget = 'summary', returnSearch = '') {
  const query = new URLSearchParams();
  const previous = directoryReturnSearch(returnSearch, null);
  const locale = previous.get('lang');
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  if (previous.size) query.set('from', previous.toString());
  if (tab === 'teams') query.set('section', 'teams');
  else if (tab !== 'summary') query.set('tab', tab);
  return linkOptions({ to: '/users/$userId', params: { userId: String(userId) }, search: rawSearch(query), ...keepScroll, state: { portal: null } });
}

export function userRolesLink(userId: string, locale?: string | null) {
  const query = new URLSearchParams({ user: String(userId) });
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  return linkOptions({ to: '/roles/assignments', search: rawSearch(query), ...keepScroll, state: { portal: null } });
}

export function userTeamsLink(userName: string, locale?: string | null) {
  const query = new URLSearchParams();
  const name = Array.from(userName.trim()).slice(0, maxSearchLength).join('');
  if (name) query.set('q', name);
  if (locale === 'id' || locale === 'en') query.set('lang', locale);
  return linkOptions({ to: '/teams', search: rawSearch(query), state: { portal: null } });
}

export function backToDirectoryLink(query: URLSearchParams, userId: string) {
  return linkOptions({ to: '/users', search: rawSearch(query), ...keepScroll, replace: true, state: { portal: { focusDirectoryUser: userId } } });
}
