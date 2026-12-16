import { useEffect, useState } from 'react';
import { portalConnectionRestoredEvent } from '@/lib/portal-connectivity';
import { readHealth } from './health-api';

export type ConnectivityStatus = 'connected' | 'offline' | 'checking' | 'reconnecting' | 'unreachable';

const retryDelays = [1000, 2500];
const probeTimeout = 3000;

export function usePortalConnectivity() {
  const [status, setStatus] = useState<ConnectivityStatus>(() => navigator.onLine === false ? 'offline' : 'checking');
  const [retryRequest, setRetryRequest] = useState(0);

  useEffect(() => {
    let disconnected = navigator.onLine === false || retryRequest > 0;
    let disposed = false;
    let active: AbortController | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      active?.abort();
      active = undefined;
      clearTimeout(retryTimer);
    }

    function offline() {
      stop();
      disconnected = true;
      setStatus('offline');
    }

    async function check(attempt: number, recovering: boolean) {
      const controller = new AbortController();
      active = controller;
      const timeout = setTimeout(() => controller.abort(), probeTimeout);
      let available = false;
      try {
        available = await readHealth(controller.signal);
      } catch {
        // A timeout or failed request does not imply that the browser is offline.
      } finally {
        clearTimeout(timeout);
      }
      if (disposed || active !== controller) return;
      active = undefined;
      if (navigator.onLine === false) return offline();
      if (available && !controller.signal.aborted) {
        disconnected = false;
        setStatus('connected');
        if (recovering) window.dispatchEvent(new Event(portalConnectionRestoredEvent));
      } else if (recovering && attempt < retryDelays.length) {
        retryTimer = setTimeout(() => void check(attempt + 1, recovering), retryDelays[attempt]);
      } else {
        setStatus('unreachable');
      }
    }

    function online() {
      if (!disconnected || navigator.onLine === false) return;
      disconnected = false;
      stop();
      setStatus('reconnecting');
      void check(0, true);
    }

    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    queueMicrotask(() => {
      if (disposed || active) return;
      if (navigator.onLine === false) offline();
      else if (disconnected) online();
      else void check(0, false);
    });

    return () => {
      disposed = true;
      stop();
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [retryRequest]);

  return { status, retry: () => {
    if (status === 'unreachable' && navigator.onLine !== false) setRetryRequest((value) => value + 1);
  } };
}
