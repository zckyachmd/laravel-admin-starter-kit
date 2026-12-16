import { useLayoutEffect, useRef } from 'react';
import { useRealtimeChannel, type RealtimeTransport } from '@/lib/realtime/use-realtime';

export function useInboxRealtime(transport: RealtimeTransport,
  identityId: number | undefined, invalidate: () => void, teamId?: number) {
  const name = identityId === undefined ? undefined
    : `private-portal.inbox.${identityId}${teamId === undefined ? '' : `.team.${teamId}`}`;
  const debounce = useRef<number>(undefined);
  useLayoutEffect(() => () => {
    window.clearTimeout(debounce.current);
    debounce.current = undefined;
  }, [name, transport]);

  function notify() {
    if (debounce.current !== undefined) return;
    debounce.current = window.setTimeout(() => {
      debounce.current = undefined;
      invalidate();
    }, 80);
  }

  const { live, status } = useRealtimeChannel(transport, name ? {
    name,
    endpoint: teamId === undefined ? '/api/v1/notifications/broadcast-auth' : `/api/v1/teams/${teamId}/notifications/broadcast-auth`,
    event: 'inbox.changed',
    onReady: notify,
    onEvent: notify,
    onRejected: (status) => { if (status === 401 || status === 403) notify(); },
  } : undefined);

  return { live, realtimeStatus: status };
}
