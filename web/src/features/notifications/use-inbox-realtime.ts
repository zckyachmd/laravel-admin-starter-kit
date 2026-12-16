import { useEffect, useMemo, useRef, useState } from 'react';
import { csrfHeaders } from '@/lib/api/csrf';
import { authCapabilities } from '@/lib/api/auth-capabilities';

export type InboxRealtimeStatus = 'not-expected' | 'connecting' | 'connected' | 'unavailable';

const connectionGraceMs = 5000;

export function useInboxRealtime(
  identityId: number | undefined, invalidate: () => void, teamId?: number,
  sessionChannel?: string, expireSession?: () => void, recheckSession?: () => void,
) {
  const live = useRef(false);
  const config = authCapabilities().inbox_realtime;
  const channelName = identityId === undefined || !config ? undefined
    : `private-portal.inbox.${identityId}${teamId === undefined ? '' : `.team.${teamId}`}`;
  const target = useMemo(() => config && (channelName || sessionChannel) ? { config, channelName, sessionChannel } : undefined,
    [channelName, config, sessionChannel]);
  const [connection, setConnection] = useState<{
    target: NonNullable<typeof target>; status: 'connected' | 'unavailable';
  }>();

  useEffect(() => {
    if (!target) return;
    const { config, channelName, sessionChannel } = target;
    const lifecycle = new AbortController();
    const endpoint = teamId === undefined ? '/api/v1/notifications/broadcast-auth' : `/api/v1/teams/${teamId}/notifications/broadcast-auth`;
    let disconnect: (() => void) | undefined;
    let debounce: number | undefined;

    const unavailable = () => {
      if (lifecycle.signal.aborted) return;
      live.current = false;
      window.clearTimeout(grace);
      setConnection({ target, status: 'unavailable' });
    };
    const grace = window.setTimeout(unavailable, connectionGraceMs);

    const notify = () => {
      if (lifecycle.signal.aborted || debounce !== undefined) return;
      debounce = window.setTimeout(() => { debounce = undefined; invalidate(); }, 80);
    };

    void import('pusher-js').then(({ default: Pusher }) => {
      if (lifecycle.signal.aborted) return;
      const secure = location.protocol === 'https:';
      const port = location.port ? Number(location.port) : secure ? 443 : 80;
      const pusher = new Pusher(config.key, {
        cluster: 'mt1',
        wsHost: location.hostname,
        wsPort: port,
        wssPort: port,
        wsPath: config.path,
        forceTLS: secure,
        enabledTransports: ['ws'],
        enableStats: false,
        channelAuthorization: {
          endpoint,
          transport: 'ajax',
          customHandler: ({ socketId, channelName: requestedChannel }, callback) => {
            void (async () => {
              const signal = AbortSignal.any([lifecycle.signal, AbortSignal.timeout(8000)]);
              const sessionAuth = requestedChannel === sessionChannel;
              if (!sessionAuth && requestedChannel !== channelName) throw new Error('Unexpected realtime channel');
              const response = await fetch(sessionAuth ? '/api/v1/auth/session/broadcast-auth' : endpoint, {
                method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
                headers: { ...await csrfHeaders(signal), Accept: 'application/json', 'Content-Type': 'application/json' },
                body: JSON.stringify({ socket_id: socketId, channel_name: requestedChannel }),
              });
              if (lifecycle.signal.aborted) return;
              if (sessionAuth && response.status === 401) expireSession?.();
              else if (sessionAuth && !response.ok) recheckSession?.();
              else if (!sessionAuth && (response.status === 401 || response.status === 403)) notify();
              if (!response.ok) throw new Error('Inbox subscription unavailable');
              const data: unknown = await response.json();
              if (!data || typeof data !== 'object' || !('auth' in data) || typeof data.auth !== 'string') {
                throw new Error('Invalid inbox subscription response');
              }
              if (!lifecycle.signal.aborted) callback(null, { auth: data.auth });
            })().catch(() => {
              if (!lifecycle.signal.aborted) callback(new Error('Realtime subscription unavailable'), null);
            });
          },
        },
      });
      disconnect = () => pusher.disconnect();
      pusher.connection.bind('state_change', ({ current }: { current: string }) => {
        if (current !== 'connected' && (live.current || ['unavailable', 'failed', 'disconnected'].includes(current))) {
          unavailable();
        }
      });
      const ready = () => {
        if (lifecycle.signal.aborted) return;
        live.current = true;
        window.clearTimeout(grace);
        setConnection({ target, status: 'connected' });
      };
      if (sessionChannel) {
        const session = pusher.subscribe(sessionChannel);
        session.bind('pusher:subscription_error', unavailable);
        session.bind('pusher:subscription_succeeded', () => {
          if (!channelName) ready();
          // Close the small gap between channel authorization and subscription, including reconnects.
          if (!lifecycle.signal.aborted) recheckSession?.();
        });
        session.bind('session.revoked', () => {
          if (!lifecycle.signal.aborted) expireSession?.();
        });
      }
      if (channelName) {
        const channel = pusher.subscribe(channelName);
        channel.bind('pusher:subscription_error', unavailable);
        channel.bind('pusher:subscription_succeeded', () => {
          ready();
          // Reconcile changes made between the first REST read and channel authorization.
          notify();
        });
        channel.bind('inbox.changed', notify);
      }
    }).catch(unavailable); // REST remains available when realtime cannot load.

    return () => {
      live.current = false;
      lifecycle.abort();
      window.clearTimeout(debounce);
      window.clearTimeout(grace);
      disconnect?.();
    };
  }, [target, invalidate, teamId, expireSession, recheckSession]);

  const status: InboxRealtimeStatus = !target ? 'not-expected'
    : target === connection?.target ? connection.status : 'connecting';

  return { live, realtimeStatus: status };
}
