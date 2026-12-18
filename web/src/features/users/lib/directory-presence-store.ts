import { isPublicEntityId } from '@/lib/public-entity-id';
import type { PresenceObservation } from '../api/users-api';

export type DisplayPresence = PresenceObservation['state'] | 'unknown';
export type PresenceRecord = { id: string; presence?: PresenceObservation | null; last_seen_at?: string | null };
type Display = { state: DisplayPresence; lastSeenAt?: string | null };
type Entry = { display: Display; until: number; refreshed: boolean };

export function createDirectoryPresenceStore() {
  const entries = new Map<string, Entry>();
  const listeners = new Map<string, Set<() => void>>();
  const observed = new Map<Element, { id: string; visible: boolean }>();
  const refreshListeners = new Set<() => void>();
  const requestRefresh = () => refreshListeners.forEach((notify) => notify());
  let observer: IntersectionObserver | undefined;
  let expiryTimer: number | undefined;

  function scheduleExpiry() {
    window.clearTimeout(expiryTimer);
    let earliest = Infinity;
    for (const entry of entries.values()) earliest = Math.min(earliest, entry.until);
    if (!Number.isFinite(earliest)) return;
    expiryTimer = window.setTimeout(() => {
      const now = Date.now();
      for (const [id, entry] of entries) if (entry.until <= now) {
        entries.set(id, { ...entry, until: Infinity, display: { ...entry.display, state: 'unknown' } });
        listeners.get(id)?.forEach((notify) => notify());
      }
      scheduleExpiry();
    }, Math.min(2_147_483_647, Math.max(1, earliest - Date.now())));
  }

  function write({ id, presence, last_seen_at }: PresenceRecord, refreshed: boolean) {
    const previous = entries.get(id);
    if (!refreshed && previous && (previous.refreshed || presence === undefined)) return;
    const until = presence ? Date.parse(presence.expires_at) : NaN;
    const known = presence && (presence.state === 'online' || presence.state === 'idle' || presence.state === 'offline')
      && Number.isFinite(until) && until > Date.now();
    const state: DisplayPresence = known ? presence.state : 'unknown';
    const lastSeenAt = last_seen_at === undefined ? previous?.display.lastSeenAt : last_seen_at;
    const display = previous && previous.display.state === state && previous.display.lastSeenAt === lastSeenAt
      ? previous.display : { state, lastSeenAt };
    entries.set(id, { display, until: known ? until : Infinity, refreshed });
    if (display !== previous?.display) listeners.get(id)?.forEach((notify) => notify());
  }

  return {
    requestRefresh,
    onRefresh(notify: () => void) {
      refreshListeners.add(notify);
      return () => { refreshListeners.delete(notify); };
    },
    read: (id: string) => entries.get(id)?.display,
    subscribe(id: string, notify: () => void) {
      const registered = listeners.get(id) ?? new Set();
      registered.add(notify);
      listeners.set(id, registered);
      return () => {
        registered.delete(notify);
        if (registered.size === 0) {
          listeners.delete(id);
          entries.delete(id);
          scheduleExpiry();
        }
      };
    },
    seed(record: PresenceRecord) {
      if (!isPublicEntityId(record.id)) return;
      write(record, false);
      scheduleExpiry();
    },
    observe(id: string, node: Element) {
      if (!isPublicEntityId(id)) return undefined;
      if (!observer && typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver((intersections) => {
          let entered = false;
          for (const { target, isIntersecting } of intersections) {
            const item = observed.get(target);
            if (!item) continue;
            entered ||= isIntersecting && !item.visible;
            item.visible = isIntersecting;
          }
          if (entered) requestRefresh();
        });
      }
      observed.set(node, { id, visible: observer === undefined });
      observer?.observe(node);
      if (!observer) requestRefresh();
      return () => {
        observed.delete(node);
        observer?.unobserve(node);
        if (observed.size === 0) { observer?.disconnect(); observer = undefined; }
      };
    },
    visible() {
      return [...new Set([...observed].filter(([node, { visible }]) => visible && !node.closest('[aria-hidden="true"], [inert]'))
        .map(([, { id }]) => id))].slice(0, 50);
    },
    apply(ids: readonly string[], rows: readonly PresenceRecord[]) {
      const response = new Map(rows.map((row) => [row.id, row]));
      for (const id of ids) if (listeners.has(id)) write(response.get(id) ?? { id, last_seen_at: null }, true);
      scheduleExpiry();
    },
  };
}

export type DirectoryPresenceStore = ReturnType<typeof createDirectoryPresenceStore>;
