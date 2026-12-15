import { useEffect, useState } from 'react';
import { WifiOffIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { readHealth } from '@/features/health/health-api';
import { portalConnectionRestoredEvent } from '@/lib/portal-connectivity';
import type { Locale } from '@/locales';
import { connectivityCopy } from '@/locales/connectivity';

type Status = 'connected' | 'offline' | 'checking' | 'unreachable';

const retryDelays = [1000, 2500];
const probeTimeout = 3000;

export function PortalConnectivity({ locale }: { locale: Locale }) {
  const [status, setStatus] = useState<Status>(() => navigator.onLine ? 'connected' : 'offline');
  const [retryRequest, setRetryRequest] = useState(0);

  useEffect(() => {
    let disconnected = !navigator.onLine || retryRequest > 0;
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

    async function check(attempt: number) {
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
      if (!navigator.onLine) return offline();
      if (available && !controller.signal.aborted) {
        disconnected = false;
        setStatus('connected');
        window.dispatchEvent(new Event(portalConnectionRestoredEvent));
      } else if (attempt < retryDelays.length) {
        retryTimer = setTimeout(() => void check(attempt + 1), retryDelays[attempt]);
      } else {
        setStatus('unreachable');
      }
    }

    function online() {
      if (!disconnected || !navigator.onLine) return;
      stop();
      setStatus('checking');
      void check(0);
    }

    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    if (navigator.onLine) online();
    else offline();

    return () => {
      disposed = true;
      stop();
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [retryRequest]);

  const copy = connectivityCopy[locale];
  return <div role="status" aria-live="polite" aria-atomic="true">
    {status !== 'connected' && <Alert role="none" variant="warning" className="mb-4">
      <WifiOffIcon size={18} aria-hidden="true" />
      <AlertDescription>{copy[status]}</AlertDescription>
      {status === 'unreachable' && <AlertAction>
        <Button variant="ghost" onClick={() => setRetryRequest((value) => value + 1)}>{copy.retry}</Button>
      </AlertAction>}
    </Alert>}
  </div>;
}
