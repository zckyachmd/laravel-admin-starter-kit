import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Locale } from '@/locales';
import { notificationsCopy } from '@/locales/notifications';
import { presentNotifications, type NotificationPage } from './notifications-api';
import type { NotificationInbox } from './use-notification-inbox';

function foreground() {
  return document.visibilityState === 'visible' && document.hasFocus();
}

export function useForegroundNotificationToasts({ scope, feed }: NotificationInbox, locale: Locale, teamId?: number) {
  const baseline = useRef<{ scope: string; newest: NotificationPage['data'][number] | undefined }>(undefined);
  const lifetime = useRef<AbortController>(null);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, [scope]);

  useEffect(() => {
    if (!feed) {
      baseline.current = undefined;
      return;
    }
    const previous = baseline.current;
    const newest = feed.data[0];
    baseline.current = { scope, newest };
    const signal = lifetime.current?.signal;
    if (previous?.scope !== scope || !signal || !foreground()) return;

    const watermark = previous.newest;
    const ids = feed.data.filter((item) => !item.read_at && (!watermark || item.created_at > watermark.created_at
      || (item.created_at === watermark.created_at && item.id > watermark.id))).map((item) => item.id);
    if (!ids.length) return;

    void presentNotifications(ids, signal, teamId).then((accepted) => {
      if (signal.aborted || !accepted.length) return;
      const copy = notificationsCopy[locale];
      toast(accepted.length === 1 ? copy.accessRequest : copy.newArrivals(accepted.length), { id: accepted[0] });
    }).catch(() => {
      // An unreachable foreground claim must not prevent the background push fallback.
    });
  }, [scope, feed, locale, teamId]);
}
