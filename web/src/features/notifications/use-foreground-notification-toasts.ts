import { createElement, useEffect, useRef } from 'react';
import { BellIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { showPortalToast } from '@/lib/portal-toast';
import type { Locale } from '@/locales';
import { notificationsCopy } from '@/locales/notifications';
import { presentNotifications, type NotificationPage } from './notifications-api';
import type { NotificationInbox } from './use-notification-inbox';

function foreground() {
  return document.visibilityState === 'visible' && document.hasFocus();
}

export function useForegroundNotificationToasts({ scope, feed, markRead }: NotificationInbox, locale: Locale, reviewHref: string, teamId?: number) {
  const navigate = useNavigate();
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

    void presentNotifications(ids, signal, teamId, foreground).then((accepted) => {
      if (signal.aborted || !foreground() || !accepted.length) return;
      const copy = notificationsCopy[locale];
      const visual = { id: accepted[0], icon: createElement(BellIcon, { size: 16, 'aria-hidden': true }), description: copy.inApp };
      if (accepted.length > 1) {
        showPortalToast(copy.newArrivals(accepted.length), { ...visual, bodyAction: { to: reviewHref } });
        return;
      }
      showPortalToast(copy.accessRequest, {
        ...visual,
        action: {
          label: copy.review,
          onClick: () => {
            if (signal.aborted) return;
            if (accepted.length === 1 && accepted[0]) void markRead(accepted[0]);
            void navigate(reviewHref);
          },
        },
      });
    }).catch(() => {
      // An unreachable foreground claim must not prevent the background push fallback.
    });
  }, [scope, feed, locale, markRead, navigate, reviewHref, teamId]);
}
