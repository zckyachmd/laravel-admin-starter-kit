import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { connectionRestoredEvent } from '@/lib/connectivity-events';
import { useRealtimeChannel, type RealtimeTransport } from '@/lib/realtime/use-realtime';
import type { DirectoryUser, PresenceObservation } from '../api/users-api';

const channelName = 'private-directory.presence';
const refreshWindow = 400;
const recoveryJoinWindow = 5_000;
export type DisplayPresence = PresenceObservation['state'] | 'unknown';

export function useDirectoryPresenceChannel(transport: RealtimeTransport, suppliedChannel: string | undefined,
  fetching: boolean, invalidate: () => void, expireSession: () => void, reconcile: () => boolean) {
  const timer = useRef<number>(undefined);
  const pending = useRef(false);
  const recovered = useRef<{ request: typeof reconcile; at: number }>(null);
  const eligible = transport && suppliedChannel === channelName;
  const current = useRef({ eligible, fetching, invalidate });
  useLayoutEffect(() => { current.current = { eligible, fetching, invalidate }; }, [eligible, fetching, invalidate]);
  const flush = useCallback(() => {
    const { eligible, fetching, invalidate } = current.current;
    if (!eligible || fetching || !navigator.onLine || !pending.current) return;
    pending.current = false;
    invalidate();
  }, []);

  function queue() {
    pending.current = true;
    if (timer.current !== undefined) return;
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      flush();
    }, refreshWindow);
  }

  useEffect(() => {
    if (!fetching && timer.current === undefined) flush();
  }, [fetching, flush]);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    pending.current = false;
  }, [transport, eligible]);

  const { live } = useRealtimeChannel(transport, eligible ? {
    name: channelName,
    endpoint: '/api/v1/users/presence/broadcast-auth',
    event: 'directory.presence-changed',
    expectedAccount: transport.identityId,
    onEvent: queue,
    onReady: () => {
      const last = recovered.current;
      recovered.current = null;
      // A REST snapshot taken during this reconnect also covers the ready refresh.
      if (last?.request === reconcile && (fetching || Date.now() - last.at <= recoveryJoinWindow)) return;
      queue();
    },
    onRejected: (status) => { if (status === 401) expireSession(); },
  } : undefined);
  const restore = useEffectEvent(() => {
    if ((eligible && live.current) || navigator.onLine === false || !reconcile()) return;
    pending.current = false;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    recovered.current = { request: reconcile, at: Date.now() };
  });
  useEffect(() => {
    // Do not fetch on raw browser online events or on a WebSocket failure by itself.
    window.addEventListener(connectionRestoredEvent, restore);
    return () => window.removeEventListener(connectionRestoredEvent, restore);
  }, []);

  return Boolean(eligible);
}

// Read observation expiry locally, even if the WebSocket temporarily can't reach the server.
export function useDirectoryPresenceRows(rows: readonly DirectoryUser[] | undefined, enabled: boolean) {
  const [tick, setTick] = useState(0);
  const now = Date.now();
  const result = new Map<number, DisplayPresence>();
  let earliest = Infinity;
  if (enabled) for (const row of rows ?? []) {
    const state = row.presence?.state;
    const expiry = typeof row.presence?.expires_at === 'string' ? Date.parse(row.presence.expires_at) : NaN;
    if ((state === 'online' || state === 'idle' || state === 'offline') && Number.isFinite(expiry) && expiry > now) {
      result.set(row.id, state);
      earliest = Math.min(earliest, expiry);
    } else result.set(row.id, 'unknown');
  }
  useEffect(() => {
    if (!Number.isFinite(earliest)) return;
    const timer = window.setTimeout(() => setTick((value) => value + 1), Math.min(2_147_483_647, Math.max(1, earliest - Date.now())));
    return () => window.clearTimeout(timer);
  }, [earliest, tick]);
  return result;
}
