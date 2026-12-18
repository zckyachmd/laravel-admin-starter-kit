import { useEffect, useEffectEvent, useState } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { connectionRestoredEvent } from '@/lib/connectivity-events';
import { useRealtimeChannel, type RealtimeTransport } from '@/lib/realtime/use-realtime';
import { readDirectoryPresence } from '../api/directory-presence-api';
import { createDirectoryPresenceStore } from '../lib/directory-presence-store';

const channelName = 'private-directory.presence';
const refreshWindow = 400;
const minRequestInterval = 1250;

export function useDirectoryPresenceChannel(transport: RealtimeTransport, suppliedChannel: string | undefined,
  expireSession: () => void, reconcile: () => boolean) {
  const [store] = useState(createDirectoryPresenceStore);
  const eligible = transport && suppliedChannel === channelName;
  const { status } = useRealtimeChannel(transport, eligible ? {
    name: channelName,
    endpoint: '/api/v1/users/presence/broadcast-auth',
    event: 'directory.presence-changed',
    expectedAccount: transport.identityId,
    onEvent: () => store.requestRefresh(),
    onRejected: (code) => { if (code === 401) expireSession(); },
  } : undefined);
  const expire = useEffectEvent(expireSession);
  const accountId = eligible ? transport.identityId : undefined;
  const live = status === 'connected';

  useEffect(() => {
    if (accountId === undefined || !live) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let waiting = false;
    let pending = false;
    let notBefore = 0;
    let blocked = false;

    function queue() {
      pending = true;
      if (controller.signal.aborted || waiting || blocked || timer !== undefined || !navigator.onLine) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        void read();
      }, Math.min(2_147_483_647, Math.max(refreshWindow, notBefore - Date.now())));
    }

    async function read() {
      if (controller.signal.aborted || waiting || blocked || !pending || !navigator.onLine || accountId === undefined) return;
      pending = false;
      const ids = store.visible();
      if (ids.length === 0) return;
      waiting = true;
      notBefore = Date.now() + minRequestInterval;
      try {
        const rows = await readDirectoryPresence(accountId, ids, AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]));
        if (!controller.signal.aborted) store.apply(ids, rows);
      } catch (error) {
        if (controller.signal.aborted || !(error instanceof ApiHttpError)) return;
        if ([401, 403, 404, 409, 422].includes(error.status)) {
          blocked = true;
          store.apply(ids, []);
          if (error.status === 401) expire();
        } else if (error.status === 429) {
          notBefore = Math.max(notBefore, retryAfterTime(error) || Date.now() + 30_000);
        }
      } finally {
        waiting = false;
        if (pending) queue();
      }
    }

    const unsub = store.onRefresh(queue);
    queue();
    return () => { controller.abort(); window.clearTimeout(timer); unsub(); };
  }, [store, accountId, live]);

  const restore = useEffectEvent(() => {
    if (live) return;
    if (navigator.onLine !== false) reconcile();
  });
  useEffect(() => {
    // Health recovery of the directory itself is distinct from presence snapshots.
    window.addEventListener(connectionRestoredEvent, restore);
    return () => window.removeEventListener(connectionRestoredEvent, restore);
  }, []);

  return eligible ? store : undefined;
}
