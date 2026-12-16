import { useEffect, useEffectEvent, useRef } from 'react';
import { toast } from 'sonner';
import { connectivityCopy } from '@/locales/connectivity';
import type { Locale } from '@/locales';
import type { ConnectivityStatus } from './use-connectivity';

const toastId = 'connectivity-status';

export function useConnectivityToast(locale: Locale | undefined, status: ConnectivityStatus, retry: () => void) {
  const lastOfflineNotice = useRef<number | undefined>(undefined);
  const shown = useRef<'offline' | 'unreachable' | undefined>(undefined);
  const retryLatest = useEffectEvent(retry);

  useEffect(() => {
    if (!locale) return;
    const copy = connectivityCopy[locale];
    let timer: ReturnType<typeof setTimeout> | undefined;
    if ((status === 'offline' || status === 'unreachable') && shown.current !== status) {
      timer = setTimeout(() => {
        if (status === 'offline') {
          const last = lastOfflineNotice.current;
          if (last !== undefined && Date.now() - last < 15_000 && shown.current === undefined) return;
          lastOfflineNotice.current = Date.now();
        }
        shown.current = status;
        toast.dismiss(`${toastId}-recovered`);
        toast.warning(copy[status], {
          id: toastId, duration: Infinity, className: 'app-toast-persistent',
          action: status === 'unreachable' ? {
            label: copy.retry,
            onClick: (event) => { event.preventDefault(); retryLatest(); },
          } : undefined,
        });
      }, 700);
    } else if (status === 'connected' && shown.current) {
      timer = setTimeout(() => {
        shown.current = undefined;
        toast.dismiss(toastId);
        toast.success(copy.restored, { id: `${toastId}-recovered` });
      }, 2000);
    }
    return () => clearTimeout(timer);
  }, [locale, status]);

  useEffect(() => () => { toast.dismiss(toastId); toast.dismiss(`${toastId}-recovered`); }, []);
}
