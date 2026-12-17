import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationFilter, NotificationPage } from './notifications-api';
import type { NotificationInbox } from './use-notification-inbox';

type Pages = {
  key: string;
  data?: NotificationPage['data'];
  cursor?: string | null;
  pending?: boolean;
  failed?: boolean;
};

export function useNotificationPages({ scope, feedVersion, feed, error, readPage }: NotificationInbox, filter: NotificationFilter) {
  const initialized = feed !== undefined;
  const blocked = error === 'forbidden';
  const anchor = feed?.data.at(-1)?.id;
  const key = JSON.stringify([scope, feedVersion, filter, anchor, filter === 'unread' ? feed?.meta.unread_count : undefined]);
  const [pages, setPages] = useState<Pages>();
  const current = pages?.key === key ? pages : undefined;
  const request = useRef<AbortController>(null);
  const load = useCallback((cursor?: string) => {
    if (blocked || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPages((previous) => ({ ...(previous?.key === key ? previous : { key }), pending: true, failed: false }));
    void readPage(filter, cursor, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      setPages((previous) => ({
        key,
        data: [...(cursor && previous?.key === key ? previous.data ?? [] : []), ...page.data],
        cursor: page.meta.next_cursor,
      }));
    }).catch(() => {
      if (controller.signal.aborted) return;
      setPages((previous) => ({ ...(previous?.key === key ? previous : { key }), pending: false, failed: true }));
    }).finally(() => { if (request.current === controller) request.current = null; });
  }, [blocked, filter, key, readPage]);

  useEffect(() => {
    let disposed = false;
    if (initialized && filter === 'unread') queueMicrotask(() => { if (!disposed) load(); });
    return () => {
      disposed = true;
      request.current?.abort();
      request.current = null;
    };
  }, [initialized, filter, load]);

  const first = filter === 'all' ? feed?.data : current?.data;
  const seen = new Set(first?.map((item) => item.id));
  const items = filter === 'all' && first
    ? [...first, ...(current?.data ?? []).filter((item) => !seen.has(item.id))]
    : first;
  const cursor = current?.cursor === undefined && filter === 'all' ? feed?.meta.next_cursor : current?.cursor;
  return { items, cursor, pending: current?.pending, failed: current?.failed, load };
}
