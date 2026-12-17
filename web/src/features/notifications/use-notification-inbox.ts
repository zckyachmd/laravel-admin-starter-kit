import type { RealtimeTransport } from '@/lib/realtime/use-realtime';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { connectionRestoredEvent } from '@/lib/connectivity-events';
import { ApiHttpError } from '@/lib/api/errors';
import { markNotificationRead, readNotifications, type NotificationFilter, type NotificationPage } from './notifications-api';
import type { WebPushConfiguration } from './web-push-controls';
import { useInboxRealtime } from './use-inbox-realtime';

function accessDenied(error: unknown) {
  return error instanceof ApiHttpError && (error.status === 401 || error.status === 403);
}

// Only a collection read can distinguish missing team access from a missing item.
function inboxReadDenied(error: unknown, teamId: number | undefined) {
  return accessDenied(error) || (teamId !== undefined && error instanceof ApiHttpError && error.status === 404);
}

export function useNotificationInbox({ identityId, teamId, teamName, readOnly, enabled, transport }: {
  identityId: number;
  teamId?: number;
  teamName?: string;
  readOnly: boolean;
  enabled: boolean;
  transport: RealtimeTransport;
}) {
  const scope = JSON.stringify([identityId, teamId ?? teamName, readOnly]);
  const [feed, setFeed] = useState<{ scope: string; page: NotificationPage }>();
  const [device, setDevice] = useState<{ scope: string; configuration: WebPushConfiguration }>();
  const [failure, setFailure] = useState<{ scope: string; error: 'failed' | 'forbidden' }>();
  const error = failure?.scope === scope ? failure.error : undefined;
  const [markFailed, setMarkFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Invalidate cursor pages and toast work even if the same team becomes available again.
  const [feedVersion, setFeedVersion] = useState(0);
  const write = useRef<AbortController>(null);
  const read = useRef<AbortController>(null);

  const dirty = useRef(false);
  const denied = useRef<string>(null);
  const queuedReads = useRef(new Set<string>());

  const updateFeed = useCallback((update: (current: NotificationPage | undefined) => NotificationPage | undefined) => {
    setFeed((current) => {
      const page = update(current?.scope === scope ? current.page : undefined);
      return page ? { scope, page } : current?.scope === scope ? undefined : current;
    });
  }, [scope]);

  const setWebPushConfiguration = useCallback((configuration: WebPushConfiguration | undefined) => {
    if (configuration && denied.current === scope) return;
    setDevice((current) => configuration ? { scope, configuration } : current?.scope === scope ? undefined : current);
  }, [scope]);

  const refresh = useCallback(() => {
    if (read.current || write.current) { dirty.current = true; return; }
    if (denied.current !== scope) setFailure(undefined);
    setAttempt((previous) => previous + 1);
  }, [scope]);

  const forgetOnAccessDenied = useCallback(() => {
    if (denied.current !== scope) setFeedVersion((version) => version + 1);
    denied.current = scope;
    dirty.current = false;
    read.current?.abort();
    write.current?.abort();
    read.current = null;
    write.current = null;
    queuedReads.current = new Set();
    updateFeed(() => undefined);
    setWebPushConfiguration(undefined);
    setMarkFailed(false);
    setFailure({ scope, error: 'forbidden' });
  }, [scope, updateFeed, setWebPushConfiguration]);

  const { live, realtimeStatus } = useInboxRealtime(
    transport, error === 'forbidden' || !enabled ? undefined : identityId, refresh, teamId,
  );

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    read.current = controller;
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readNotifications(controller.signal, teamId).then((page) => {
        if (controller.signal.aborted) return;
        if (write.current) dirty.current = true;
        else updateFeed(() => page);
        denied.current = null;
        setFailure(undefined);
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (inboxReadDenied(reason, teamId)) forgetOnAccessDenied();
        else if (denied.current !== scope) setFailure({ scope, error: 'failed' });
      }).finally(() => {
        if (read.current !== controller) return;
        read.current = null;
        if (!controller.signal.aborted && dirty.current && !write.current) {
          dirty.current = false;
          refresh();
        }
      });
    });
    return () => { controller.abort(); if (read.current === controller) read.current = null; };
  }, [attempt, enabled, updateFeed, forgetOnAccessDenied, refresh, teamId, scope]);

  useEffect(() => {
    if (!enabled) return;
    let wakeTimer: number | undefined;
    function recheckAfterResume() {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(wakeTimer);
      wakeTimer = window.setTimeout(() => {
        if (document.visibilityState === 'visible' && !read.current) refresh();
      }, 120);
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) recheckAfterResume();
    }
    window.addEventListener(connectionRestoredEvent, refresh);
    window.addEventListener('focus', recheckAfterResume);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', recheckAfterResume);
    return () => {
      window.clearTimeout(wakeTimer);
      window.removeEventListener(connectionRestoredEvent, refresh);
      window.removeEventListener('focus', recheckAfterResume);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', recheckAfterResume);
    };
  }, [enabled, refresh, scope]);

  useLayoutEffect(() => {
    return () => {
      queuedReads.current = new Set();
      dirty.current = false;
      read.current?.abort();
      write.current?.abort();
      read.current = null;
      write.current = null;
    };
  }, [scope, enabled]);

  const readPage = useCallback(async (filter: NotificationFilter, cursor: string | undefined, signal: AbortSignal) => {
    try {
      return await readNotifications(signal, teamId, filter, cursor);
    } catch (reason) {
      if (!signal.aborted && inboxReadDenied(reason, teamId)) forgetOnAccessDenied();
      throw reason;
    }
  }, [forgetOnAccessDenied, teamId]);

  async function markRead(id: string) {
    if (!enabled || denied.current === scope) return;
    const queue = queuedReads.current;
    queue.add(id);
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    setMarkFailed(false);
    try {
      for (const next of queue) {
        try {
          const updated = await markNotificationRead(next, controller.signal, teamId);
          if (controller.signal.aborted) return;
          if (read.current) {
            read.current.abort();
            read.current = null;
            dirty.current = true;
          }
          updateFeed((current) => {
            if (!current) return current;
            return {
              data: current.data.map((item) => item.id === next ? updated.data : item),
              meta: { ...current.meta, unread_count: updated.meta.unread_count },
            };
          });
        } catch (reason) {
          if (controller.signal.aborted) return;
          if (accessDenied(reason)) {
            forgetOnAccessDenied();
            return;
          }
          if (teamId !== undefined && reason instanceof ApiHttpError && reason.status === 404) dirty.current = true;
          setMarkFailed(true);
        } finally {
          queue.delete(next);
        }
      }
    } finally {
      if (write.current === controller) write.current = null;
      if (!controller.signal.aborted) {
        if (dirty.current && !read.current) {
          dirty.current = false;
          refresh();
        }
      }
    }
  }

  function opened() {
    // A ready realtime connection already refreshes the feed. Without one,
    // opening remains an immediate REST fallback; never duplicate an in-flight read.
    if (enabled && !read.current && !write.current && (!live.current || error)) refresh();
  }

  return {
    scope,
    feedVersion,
    feed: feed?.scope === scope ? feed.page : undefined,
    webPushConfiguration: device?.scope === scope ? device.configuration : undefined,
    setWebPushConfiguration,
    error,
    markFailed,
    realtimeStatus,
    refresh,
    markRead,
    readPage,
    opened,
  };
}

export type NotificationInbox = ReturnType<typeof useNotificationInbox>;
