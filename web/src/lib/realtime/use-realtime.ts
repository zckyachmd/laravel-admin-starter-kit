import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type Pusher from 'pusher-js';
import { csrfHeaders } from '@/lib/api/csrf';
import { fetchWithApiTelemetry } from '@/lib/api/client-telemetry';

type Config = { key: string; path: string };
export type RealtimeStatus = 'not-expected' | 'connecting' | 'connected' | 'unavailable';
type Subscription = {
  name: string;
  endpoint: string;
  expectedAccount?: string;
  signal: AbortSignal;
  bind: (pusher: Pusher) => void;
  isLive: () => boolean;
  unavailable: () => void;
  rejected: (status: number) => void;
};

function createTransport(key: string, path: string) {
  const channels = new Map<string, Subscription>();
  let client: Pusher | undefined;
  let failed = false;

  return {
    start() {
      let disposed = false;
      failed = false;
      void import('pusher-js').then(({ default: Client }) => {
        if (disposed) return;
        const secure = location.protocol === 'https:';
        const port = location.port ? Number(location.port) : secure ? 443 : 80;
        const pusher = new Client(key, {
          cluster: 'mt1', wsHost: location.hostname, wsPort: port, wssPort: port,
          wsPath: path, forceTLS: secure, enabledTransports: ['ws'], enableStats: false,
          channelAuthorization: {
            endpoint: '',
            transport: 'ajax',
            customHandler: ({ socketId, channelName }, callback) => {
              const entry = channels.get(channelName);
              if (!entry) {
                callback(new Error('Unknown realtime channel'), null);
                return;
              }
              void (async () => {
                const signal = AbortSignal.any([entry.signal, AbortSignal.timeout(8000)]);
                const response = await fetchWithApiTelemetry(entry.endpoint, {
                  method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
                  headers: {
                    ...await csrfHeaders(signal), Accept: 'application/json', 'Content-Type': 'application/json',
                    ...(entry.expectedAccount === undefined ? {} : { 'X-Expected-Account': String(entry.expectedAccount) }),
                  },
                  body: JSON.stringify({ socket_id: socketId, channel_name: channelName }),
                });
                signal.throwIfAborted();
                if (!response.ok) {
                  entry.rejected(response.status);
                  throw new Error('Realtime authorization failed');
                }
                const data: unknown = await response.json();
                signal.throwIfAborted();
                if (!data || typeof data !== 'object' || !('auth' in data) || typeof data.auth !== 'string') {
                  throw new Error('Invalid realtime authorization response');
                }
                callback(null, { auth: data.auth });
              })().catch(() => {
                callback(new Error('Realtime subscription unavailable'), null);
                if (!entry.signal.aborted) return;
                // Pusher defers removal while authorization is pending. Once
                // that request ends, clear it before reusing the same name.
                const replacement = channels.get(channelName);
                if (client !== pusher) return;
                pusher.unsubscribe(channelName);
                if (replacement) replacement.bind(pusher);
              });
            },
          },
        });
        client = pusher;
        pusher.connection.bind('state_change', ({ current }: { current: string }) => {
          if (current === 'connected' || disposed) return;
          for (const entry of channels.values()) {
            if (entry.isLive() || ['unavailable', 'failed', 'disconnected'].includes(current)) entry.unavailable();
          }
        });
        for (const entry of channels.values()) entry.bind(pusher);
      }).catch(() => {
        if (disposed) return;
        failed = true;
        for (const entry of channels.values()) entry.unavailable();
      });
      return () => {
        disposed = true;
        client?.disconnect();
        client = undefined;
      };
    },
    subscribe(entry: Subscription) {
      channels.set(entry.name, entry);
      if (client) entry.bind(client);
      if (failed) entry.unavailable();
      return () => {
        if (channels.get(entry.name) !== entry) return;
        channels.delete(entry.name);
        client?.unsubscribe(entry.name);
      };
    },
  };
}

export function useRealtimeTransport(config: Config | null | undefined, identityId: string) {
  const key = config?.key;
  const path = config?.path;
  // An identity change creates a clean transport even if the public app key stays the same.
  const transport = useMemo(() => key && path ? { identityId, ...createTransport(key, path) } : undefined,
    [identityId, key, path]);
  useEffect(() => transport?.start(), [transport]);
  return transport;
}

export type RealtimeTransport = ReturnType<typeof useRealtimeTransport>;

// Realtime signals invalidate local state. Features reconcile authoritative data over HTTP.
type Channel = {
  name: string;
  endpoint: string;
  event: string;
  expectedAccount?: string;
  onEvent: () => void;
  onReady?: () => void;
  onRejected?: (status: number) => void;
};

export function useRealtimeChannel(transport: RealtimeTransport, channel?: Channel) {
  const { name, endpoint, event, expectedAccount } = channel ?? {};
  const callbacks = useRef({ channel, transport });
  useLayoutEffect(() => { callbacks.current = { channel, transport }; }, [channel, transport]);
  const target = useMemo(() => transport && name && endpoint && event ? { transport, name, endpoint, event, expectedAccount } : undefined,
    [transport, name, endpoint, event, expectedAccount]);
  const [state, setState] = useState<{ target: NonNullable<typeof target>; status: RealtimeStatus }>();
  const live = useRef(false);

  useEffect(() => {
    if (!target) return;
    const lifetime = new AbortController();
    function currentCallbacks() {
      const current = callbacks.current;
      return current.transport === target?.transport && current.channel?.name === target?.name
        && current.channel?.endpoint === target?.endpoint && current.channel?.event === target?.event
        && current.channel?.expectedAccount === target?.expectedAccount
        ? current.channel : undefined;
    }
    const update = (status: RealtimeStatus) => {
      if (lifetime.signal.aborted) return;
      live.current = status === 'connected';
      window.clearTimeout(timer);
      setState({ target, status });
    };
    const unavailable = () => update('unavailable');
    const timer = window.setTimeout(unavailable, 5000);
    let unbind: (() => void) | undefined;
    const unsubscribe = target.transport.subscribe({
      name: target.name, endpoint: target.endpoint, expectedAccount: target.expectedAccount, signal: lifetime.signal, isLive: () => live.current, unavailable,
      rejected: (status) => currentCallbacks()?.onRejected?.(status),
      bind: (client) => {
        const subscription = client.subscribe(target.name);
        unbind?.();
        const ready = () => {
          if (lifetime.signal.aborted) return;
          update('connected');
          currentCallbacks()?.onReady?.();
        };
        const receive = () => {
          if (!lifetime.signal.aborted) currentCallbacks()?.onEvent();
        };
        subscription.bind('pusher:subscription_error', unavailable);
        subscription.bind('subscription_error', unavailable);
        subscription.bind('pusher:subscription_succeeded', ready);
        subscription.bind(target.event, receive);
        unbind = () => {
          subscription.unbind('pusher:subscription_error', unavailable);
          subscription.unbind('subscription_error', unavailable);
          subscription.unbind('pusher:subscription_succeeded', ready);
          subscription.unbind(target.event, receive);
        };
      },
    });
    return () => {
      lifetime.abort();
      live.current = false;
      window.clearTimeout(timer);
      unbind?.();
      unsubscribe();
    };
  }, [target]);

  return {
    live,
    status: !target ? 'not-expected' as const : state?.target === target ? state.status : 'connecting' as const,
  };
}
