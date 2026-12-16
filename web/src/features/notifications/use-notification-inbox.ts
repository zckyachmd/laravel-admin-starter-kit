import { useCallback, useEffect, useRef, useState } from 'react';
import { portalConnectionRestoredEvent } from '@/lib/portal-connectivity';
import { ApiHttpError } from '@/lib/api/errors';
import { markNotificationRead, readNotifications, type NotificationPage } from './notifications-api';
import type { WebPushConfiguration } from './web-push-controls';
import { useInboxRealtime } from './use-inbox-realtime';

function accessDenied(error: unknown) {
  return error instanceof ApiHttpError && (error.status === 401 || error.status === 403);
}

export function useNotificationInbox({ identityId, teamId, enabled, updateFeed, setWebPushConfiguration }: {
  identityId: number;
  teamId?: number;
  enabled: boolean;
  updateFeed: (update: (current: NotificationPage | undefined) => NotificationPage | undefined) => void;
  setWebPushConfiguration: (value: WebPushConfiguration | undefined) => void;
}) {
  const [error, setError] = useState<'failed' | 'forbidden'>();
  const [markFailed, setMarkFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const write = useRef<AbortController>(null);
  const read = useRef<AbortController>(null);

  const dirty = useRef(false);
  const denied = useRef(false);
  const queuedReads = useRef(new Set<string>());

  const refresh = useCallback(() => {
    if (read.current || write.current) { dirty.current = true; return; }
    if (!denied.current) setError(undefined);
    setAttempt((previous) => previous + 1);
  }, []);

  const forgetOnAccessDenied = useCallback(() => {
    denied.current = true;
    dirty.current = false;
    read.current?.abort();
    write.current?.abort();
    read.current = null;
    write.current = null;
    queuedReads.current.clear();
    updateFeed(() => undefined);
    setWebPushConfiguration(undefined);
    setMarkFailed(false);
    setError('forbidden');
  }, [updateFeed, setWebPushConfiguration]);

  const live = useInboxRealtime(error === 'forbidden' || !enabled ? undefined : identityId, refresh, teamId);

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
        denied.current = false;
        setError(undefined);
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (accessDenied(reason)) forgetOnAccessDenied();
        else if (!denied.current) setError('failed');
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
  }, [attempt, enabled, updateFeed, forgetOnAccessDenied, refresh, teamId]);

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
    window.addEventListener(portalConnectionRestoredEvent, refresh);
    window.addEventListener('focus', recheckAfterResume);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', recheckAfterResume);
    return () => {
      window.clearTimeout(wakeTimer);
      window.removeEventListener(portalConnectionRestoredEvent, refresh);
      window.removeEventListener('focus', recheckAfterResume);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', recheckAfterResume);
      write.current?.abort();
    };
  }, [enabled, refresh]);

  useEffect(() => {
    const queue = queuedReads.current;
    return () => {
      queue.clear();
      write.current?.abort();
    };
  }, [updateFeed]);

  async function markRead(id: string) {
    if (!enabled || denied.current) return;
    queuedReads.current.add(id);
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    setMarkFailed(false);
    try {
      for (const next of queuedReads.current) {
        try {
          const updated = await markNotificationRead(next, controller.signal, teamId);
          if (controller.signal.aborted) return;
          if (read.current) {
            read.current.abort();
            read.current = null;
            dirty.current = true;
          }
          updateFeed((current) => {
            if (!current || !current.data.some((item) => item.id === next && !item.read_at)) return current;
            return {
              data: current.data.map((item) => item.id === next ? updated : item),
              meta: { ...current.meta, unread_count: Math.max(0, current.meta.unread_count - 1) },
            };
          });
        } catch (reason) {
          if (controller.signal.aborted) return;
          if (accessDenied(reason)) {
            forgetOnAccessDenied();
            return;
          }
          setMarkFailed(true);
        } finally {
          queuedReads.current.delete(next);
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

  return { error, markFailed, refresh, markRead, opened };
}

export type NotificationInbox = ReturnType<typeof useNotificationInbox>;
