import { useEffect, useEffectEvent, useState } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { useRealtimeChannel, type RealtimeTransport } from '@/lib/realtime/use-realtime';
import { createDirectoryPresenceStore } from '@/features/users/lib/directory-presence-store';
import { readTeamRosterPresence } from '../api/team-directory-api';

export function useTeamRosterPresence({ teamId, accountId, readOnly, channel, transport, expireSession }: {
  teamId: string; accountId: string; readOnly: boolean; channel?: string; transport: RealtimeTransport; expireSession: () => void;
}) {
  const [store] = useState(createDirectoryPresenceStore);
  const name = `private-teams.${teamId}.directory.presence`;
  const eligible = !readOnly && channel === name && transport?.identityId === accountId;
  const { status } = useRealtimeChannel(transport, eligible ? {
    name, event: 'directory.presence-changed', expectedAccount: accountId,
    endpoint: `/api/v1/teams/${teamId}/users/presence/broadcast-auth`,
    onEvent: () => store.requestRefresh(),
    onRejected: (code) => { if (code === 401) expireSession(); },
  } : undefined);

  const expire = useEffectEvent(expireSession);
  useEffect(() => {
    if (!eligible || status !== 'connected') return;
    const lifetime = new AbortController();
    let timer: number | undefined;
    let pending = false;
    let blocked = false;
    let waiting = false;
    let notBefore = 0;

    function queue() {
      pending = true;
      if (lifetime.signal.aborted || waiting || blocked || timer !== undefined || navigator.onLine === false) return;
      timer = window.setTimeout(() => { timer = undefined; void refresh(); },
        Math.min(2_147_483_647, Math.max(400, notBefore - Date.now())));
    }

    async function refresh() {
      if (lifetime.signal.aborted || waiting || blocked || !pending || navigator.onLine === false) return;
      pending = false;
      const ids = store.visible();
      if (!ids.length) return;
      waiting = true;
      notBefore = Date.now() + 1250;
      try {
        const data = await readTeamRosterPresence(teamId, accountId, ids, AbortSignal.any([lifetime.signal, AbortSignal.timeout(8_000)]));
        if (!lifetime.signal.aborted) store.apply(ids, data);
      } catch (error) {
        if (lifetime.signal.aborted || !(error instanceof ApiHttpError)) return;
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

    const unsubscribe = store.onRefresh(queue);
    queue();
    return () => { lifetime.abort(); window.clearTimeout(timer); unsubscribe(); };
  }, [eligible, status, accountId, teamId, store]);

  return readOnly ? undefined : store;
}
