import { useEffect, useEffectEvent, useRef } from 'react';
import { ApiHttpError } from '@/lib/api/errors';
import { csrfCookieHeaders, csrfHeaders } from '@/lib/api/csrf';
import { retryAfterTime } from '@/lib/api/connection-retry';
import { api } from '@/lib/api/client';

const leaseInterval = 30_000;
const idleAfter = 120_000;
const minResumeInterval = 5_000;

export function nextPresenceSend(now: number, activityAt: number, lastStartedAt?: number,
  lastStartedActive?: boolean, resumeRequested = false) {
  if (lastStartedAt === undefined) return now;
  const renewal = lastStartedAt + leaseInterval;
  const idleAt = activityAt + idleAfter;
  if (lastStartedActive === false && now < idleAt) return now;
  const transition = lastStartedActive === true ? idleAt : Infinity;
  return Math.min(renewal, transition, resumeRequested ? lastStartedAt + minResumeInterval : Infinity);
}

async function publishPresence(accountId: string, tabId: string, active: boolean, signal: AbortSignal, refreshCsrf: boolean) {
  const csrf = (!refreshCsrf && csrfCookieHeaders()) || await csrfHeaders(signal);
  signal.throwIfAborted();
  const { response } = await api.POST('/api/v1/auth/presence', {
    signal, cache: 'no-store',
    params: { header: { ...csrf, 'X-Expected-Account': String(accountId) } },
    body: { tab_id: tabId, active },
  });
  if (response.status !== 204) throw new ApiHttpError(response.status, response.headers.get('Retry-After'));
}

export function usePresenceLease(accountId: string, enabled: boolean, expireSession: () => void) {
  const tab = useRef<{ accountId: string; id: string }>(undefined);
  const rejected = useRef<string>(undefined);
  const expire = useEffectEvent(expireSession);

  useEffect(() => {
    if (!enabled || rejected.current === accountId || typeof globalThis.crypto?.randomUUID !== 'function') return;
    if (tab.current?.accountId !== accountId) tab.current = { accountId, id: globalThis.crypto.randomUUID() };
    const tabId = tab.current.id;
    let activityAt = Date.now();
    let lastStartedAt: number | undefined;
    let lastStartedActive: boolean | undefined;
    let resumeRequested = false;
    let notBefore = 0;
    let refreshCsrf = false;
    let timer: number | undefined;
    let request: AbortController | undefined;
    let pageActive = true;
    const available = () => pageActive && navigator.onLine && document.visibilityState === 'visible' && rejected.current !== accountId;

    function stop() {
      window.clearTimeout(timer);
      timer = undefined;
      request?.abort();
      request = undefined;
    }

    function schedule() {
      if (!available() || request) return;
      window.clearTimeout(timer);
      timer = undefined;
      const now = Date.now();
      const delay = Math.max(nextPresenceSend(now, activityAt, lastStartedAt, lastStartedActive, resumeRequested), notBefore) - now;
      if (delay <= 0) void send();
      else timer = window.setTimeout(schedule, Math.min(delay, 2_147_483_647));
    }

    async function send() {
      if (!available() || request) return;
      if (Date.now() < notBefore) { schedule(); return; }
      const current = new AbortController();
      request = current;
      lastStartedAt = Date.now();
      lastStartedActive = lastStartedAt - activityAt < idleAfter;
      resumeRequested = false;
      try {
        await publishPresence(accountId, tabId, lastStartedActive,
          AbortSignal.any([current.signal, AbortSignal.timeout(8_000)]), refreshCsrf);
        refreshCsrf = false;
      } catch (error) {
        if (current.signal.aborted || !(error instanceof ApiHttpError)) return;
        if ([401, 403, 404, 409, 422].includes(error.status)) {
          rejected.current = accountId;
          if (error.status === 401) expire();
        }
        if (error.status === 419) refreshCsrf = true;
        if (error.status === 429) {
          const resumeAt = retryAfterTime(error);
          if (Number.isFinite(resumeAt)) notBefore = Math.max(notBefore, resumeAt);
        }
      } finally {
        if (request === current) {
          request = undefined;
          schedule();
        }
      }
    }

    function activity(event: Event) {
      if (!event.isTrusted || !available()) return;
      activityAt = Date.now();
      if (lastStartedActive === false) schedule();
    }
    function resume() {
      resumeRequested = true;
      schedule();
    }
    function visibilityChanged() {
      if (document.visibilityState === 'visible') {
        activityAt = Date.now();
        resume();
      } else stop();
    }
    function hidePage() { pageActive = false; stop(); }
    function showPage() { pageActive = true; visibilityChanged(); }
    const activityEvents = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const event of activityEvents) document.addEventListener(event, activity, { passive: true, capture: true });
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('online', resume);
    window.addEventListener('offline', stop);
    window.addEventListener('pagehide', hidePage);
    window.addEventListener('pageshow', showPage);
    resume();
    return () => {
      pageActive = false;
      stop();
      for (const event of activityEvents) document.removeEventListener(event, activity, true);
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', stop);
      window.removeEventListener('pagehide', hidePage);
      window.removeEventListener('pageshow', showPage);
    };
  }, [accountId, enabled]);
}
