import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { Locale } from '@/locales';
import { UserAvatar } from '@/features/users/components/user-summary';
import type { DirectoryPresenceStore } from '@/features/users/lib/directory-presence-store';
import type { TeamRosterMember } from '../api/team-directory-api';

export function TeamMemberAvatar({ member, locale, store }: {
  member: TeamRosterMember; locale: Locale; store?: DirectoryPresenceStore;
}) {
  const { id, name, presence, last_seen_at } = member;
  const subscribe = useCallback((notify: () => void) => store?.subscribe(id, notify) ?? (() => {}), [store, id]);
  const read = useCallback(() => store?.read(id), [store, id]);
  const observe = useCallback((node: HTMLSpanElement | null) => node ? store?.observe(id, node) : undefined, [store, id]);
  const snapshot = useSyncExternalStore(subscribe, read, () => undefined);
  useEffect(() => { store?.seed({ id, presence, last_seen_at }); }, [store, id, presence, last_seen_at]);
  return <UserAvatar pressablePresence name={name} locale={locale} presence={store ? (snapshot?.state ?? 'unknown') : undefined}
    lastSeenAt={store ? (snapshot ? snapshot.lastSeenAt : last_seen_at) : undefined} observe={store && observe} />;
}
