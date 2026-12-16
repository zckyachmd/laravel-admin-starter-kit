import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { connectivityCopy } from '@/locales/connectivity';
import type { Locale } from '@/locales';
import type { ConnectivityStatus } from './use-portal-connectivity';

const toastId = 'portal-connectivity';

export function useConnectivityToast(locale: Locale, status: ConnectivityStatus, sessionPaused: boolean) {
  const lastOfflineNotice = useRef<number | undefined>(undefined);
  const notifiedOffline = useRef(false);

  useEffect(() => {
    const copy = connectivityCopy[locale];
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (status === 'offline' && !notifiedOffline.current) {
      timer = setTimeout(() => {
        const last = lastOfflineNotice.current;
        if (last !== undefined && Date.now() - last < 15_000) return;
        lastOfflineNotice.current = Date.now();
        notifiedOffline.current = true;
        toast.warning(copy.offline, { id: toastId, duration: Infinity, className: 'portal-toast-persistent' });
      }, 700);
    } else if (status === 'connected' && !sessionPaused && notifiedOffline.current) {
      timer = setTimeout(() => {
        notifiedOffline.current = false;
        toast.dismiss(toastId);
        toast.success(copy.restored, { id: `${toastId}-recovered` });
      }, 2000);
    }
    return () => clearTimeout(timer);
  }, [locale, sessionPaused, status]);

  useEffect(() => () => { toast.dismiss(toastId); toast.dismiss(`${toastId}-recovered`); }, []);
}
