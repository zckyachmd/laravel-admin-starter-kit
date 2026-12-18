import { factorRecoveryNotification, recoveryNotificationHasAction } from './factor-recovery-notification';
import { createElement, useEffect, useEffectEvent, useRef } from 'react';
import { BellIcon, DownloadIcon } from 'lucide-react';
import { usePortalNavigate } from '@/lib/portal-routing';
import { dismissAppToast, showAppToast } from '@/lib/app-toast';
import type { Locale } from '@/locales';
import { notificationsCopy } from '@/locales/notifications';
import { presentNotifications, type NotificationPage } from './notifications-api';
import type { NotificationInbox } from './use-notification-inbox';
import { downloadFromNotification, exportNotification } from './export-notification';
import { userExportsCopy } from '@/locales/user-exports';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import { informationalNotificationTitle, type InboxNotification } from './notification-detail';

function foreground() {
  return document.visibilityState === 'visible' && document.hasFocus();
}

export function useForegroundNotificationToasts({ scope, feedVersion, feed, markRead }: NotificationInbox, locale: Locale, reviewHref: string, teamId?: string, exportHref?: string, recoveryHref?: string, openDetail?: (item: InboxNotification) => void) {
  const navigate = usePortalNavigate();
  const timeZone = useDisplayTimeZone();
  const currentCopy = useEffectEvent(() => notificationsCopy[locale]);
  const currentLocale = useEffectEvent(() => locale);
  const currentTimeZone = useEffectEvent(() => timeZone);
  const baseline = useRef<{ scope: string; newest: NotificationPage['data'][number] | undefined }>(undefined);
  const lifetime = useRef<{ controller: AbortController; toasts: Set<string | number> }>(null);
  useEffect(() => {
    const controller = new AbortController();
    const toasts = new Set<string | number>();
    lifetime.current = { controller, toasts };
    return () => {
      controller.abort();
      toasts.forEach((id) => dismissAppToast(id));
    };
  }, [scope, feedVersion]);

  useEffect(() => {
    if (!feed) {
      baseline.current = undefined;
      return;
    }
    const previous = baseline.current;
    const newest = feed.data[0];
    baseline.current = { scope, newest };
    const active = lifetime.current;
    if (previous?.scope !== scope || !active || !foreground()) return;
    const { signal } = active.controller;

    const watermark = previous.newest;
    const ids = feed.data.filter((item) => !item.read_at && (!watermark || item.created_at > watermark.created_at
      || (item.created_at === watermark.created_at && item.id > watermark.id))).map((item) => item.id);
    if (!ids.length) return;

    const started = performance.now();
    void presentNotifications(ids, signal, teamId, foreground).then((claim) => {
      // The server lease is four seconds; leave room for second-resolution DB
      // timestamps and paint. A late response must not create a second alert.
      if (!claim || signal.aborted || !foreground() || performance.now() - started >= 2500) return;
      const accepted = claim.ids;
      const [first] = accepted;
      if (!first) return;
      const toastId = first;
      const copy = currentCopy();
      let paintFrame: number | undefined;
      function clearPaint() {
        if (paintFrame !== undefined) window.cancelAnimationFrame(paintFrame);
        paintFrame = undefined;
        document.removeEventListener('visibilitychange', dismissBeforePaint);
        window.removeEventListener('blur', dismissBeforePaint);
        signal.removeEventListener('abort', dismissBeforePaint);
      }
      function forgetToast() {
        clearPaint();
        active?.toasts.delete(toastId);
      }
      function dismissBeforePaint() {
        forgetToast();
        dismissAppToast(toastId);
      }
      const visual = {
        id: toastId, icon: createElement(BellIcon, { size: 16, 'aria-hidden': true }), description: copy.inApp,
        onDismiss: forgetToast, onAutoClose: forgetToast,
      };
      const item = feed.data.find(({ id }) => id === first);
      const localeAtDelivery = currentLocale();
      const exported = exportNotification(item, localeAtDelivery, currentTimeZone());
      const recovery = factorRecoveryNotification(item, localeAtDelivery);
      if (accepted.length > 1) {
        const includesExport = feed.data.some((notice) => accepted.includes(notice.id) && notice.type !== 'portal_access_request_submitted');
        showAppToast(copy.newArrivals(accepted.length), includesExport ? visual : {
          ...visual, bodyAction: { to: reviewHref, canActivate: () => !signal.aborted },
        });
      } else if (recovery) {
        showAppToast(recovery, recoveryNotificationHasAction(item) && recoveryHref ? { ...visual, bodyAction: {
          to: recoveryHref, canActivate: () => !signal.aborted, run: () => { if (!signal.aborted) void markRead(first); },
        } } : openDetail && item ? { ...visual, action: {
          label: copy.review, onClick: () => { if (!signal.aborted) { void markRead(item.id); openDetail(item); } },
        } } : visual);
      } else if (exported) {
        const exportVisual = {
          ...visual, icon: createElement(DownloadIcon, { size: 16, 'aria-hidden': true }),
          description: exported.detail ?? copy.inApp,
        };
        if (exported.downloadable) showAppToast(exported.title, {
          ...exportVisual,
          action: {
            label: userExportsCopy[localeAtDelivery].download,
            onClick: () => {
              if (signal.aborted) return;
              void markRead(first);
              void downloadFromNotification(first, localeAtDelivery, signal);
            },
          },
        });
        else if (exportHref) showAppToast(exported.title, {
          ...exportVisual,
          bodyAction: { to: exportHref, canActivate: () => !signal.aborted, run: () => { if (!signal.aborted) void markRead(first); } },
        });
        else showAppToast(exported.title, exportVisual);
      } else if (item?.type === 'portal_access_request_submitted') {
        showAppToast(copy.accessRequest, {
          ...visual,
          action: {
            label: copy.review,
            onClick: () => {
              if (signal.aborted) return;
              void markRead(toastId);
              void navigate(reviewHref);
            },
          },
        });
      } else if (item) {
        showAppToast(informationalNotificationTitle(item, localeAtDelivery), openDetail ? {
          ...visual, action: {
            label: copy.review,
            onClick: () => {
              if (signal.aborted) return;
              void markRead(item.id);
              openDetail(item);
            },
          },
        } : visual);
      }
      active.toasts.add(toastId);
      // Do not let a paused animation frame acknowledge a toast after a tab
      // goes to the background, or after the server's short lease can expire.
      document.addEventListener('visibilitychange', dismissBeforePaint);
      window.addEventListener('blur', dismissBeforePaint);
      signal.addEventListener('abort', dismissBeforePaint, { once: true });
      paintFrame = requestAnimationFrame(() => {
        paintFrame = requestAnimationFrame(() => {
          if (signal.aborted || !foreground() || performance.now() - started >= 2500) {
            dismissBeforePaint();
            return;
          }
          clearPaint();
          void claim.acknowledge().catch(() => undefined);
        });
      });
    }).catch(() => {
      // An unreachable foreground claim must not prevent the background push fallback.
    });
  }, [scope, feedVersion, feed, markRead, navigate, reviewHref, teamId, exportHref, recoveryHref, openDetail]);
}
