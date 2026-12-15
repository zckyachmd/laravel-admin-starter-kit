import { useCallback, useEffect, useRef, useState } from 'react';
import { BellOffIcon, CheckIcon, KeyRoundIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { portalConnectionRestoredEvent } from '@/lib/portal-connectivity';
import { ApiHttpError } from '@/lib/api/errors';
import { notificationsCopy } from '@/locales/notifications';
import type { Locale } from '@/locales';
import { markNotificationRead, readNotifications, type NotificationPage } from './notifications-api';
import { PortalPushControls, type PushConfiguration } from './portal-push-controls';
import { useInboxRealtime } from './use-inbox-realtime';
import './portal-notifications.css';

export function PortalNotifications({ locale, reviewHref, onNavigate, feed, updateFeed, pushConfiguration, setPushConfiguration, identityId }: {
  identityId: number;
  locale: Locale;
  reviewHref: string;
  onNavigate: () => void;
  feed?: NotificationPage;
  pushConfiguration?: PushConfiguration;
  setPushConfiguration: (value: PushConfiguration | undefined) => void;
  updateFeed: (update: (current: NotificationPage | undefined) => NotificationPage | undefined) => void;
}) {
  const copy = notificationsCopy[locale];
  const [error, setError] = useState<'failed' | 'forbidden'>();
  const [markFailed, setMarkFailed] = useState(false);
  const [pending, setPending] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const write = useRef<AbortController>(null);
  const read = useRef<AbortController>(null);

  const dirty = useRef(false);

  const refresh = useCallback(() => {
    if (read.current || write.current) { dirty.current = true; return; }
    setError(undefined);
    setAttempt((previous) => previous + 1);
  }, []);

  useInboxRealtime(error === 'forbidden' ? undefined : identityId, refresh);

  useEffect(() => {
    const controller = new AbortController();
    read.current = controller;
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readNotifications(controller.signal).then((page) => {
        if (controller.signal.aborted) return;
        if (write.current) dirty.current = true;
        else updateFeed(() => page);
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        const forbidden = reason instanceof ApiHttpError && [401, 403].includes(reason.status);
        if (forbidden) {
          write.current?.abort();
          setPending(undefined);
          updateFeed(() => undefined);
          setPushConfiguration(undefined);
        }
        if (forbidden) dirty.current = false;
        setError(forbidden ? 'forbidden' : 'failed');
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
  }, [attempt, updateFeed, setPushConfiguration, refresh]);

  useEffect(() => {
    window.addEventListener(portalConnectionRestoredEvent, refresh);
    return () => {
      window.removeEventListener(portalConnectionRestoredEvent, refresh);
      write.current?.abort();
    };
  }, [refresh]);

  async function markRead(id: string) {
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    setPending(id);
    setMarkFailed(false);
    try {
      const updated = await markNotificationRead(id, controller.signal);
      if (controller.signal.aborted) return;
      if (read.current) {
        read.current.abort();
        read.current = null;
        dirty.current = true;
      }
      updateFeed((current) => {
        if (!current || !current.data.some((item) => item.id === id && !item.read_at)) return current;
        return {
          data: current.data.map((item) => item.id === id ? updated : item),
          meta: { ...current.meta, unread_count: Math.max(0, current.meta.unread_count - 1) },
        };
      });
    } catch {
      if (!controller.signal.aborted) setMarkFailed(true);
    } finally {
      if (write.current === controller) write.current = null;
      if (!controller.signal.aborted) {
        setPending(undefined);
        if (dirty.current && !read.current) {
          dirty.current = false;
          refresh();
        }
      }
    }
  }

  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return <div className="portal-notifications-feed">
    {!feed && !error && <div className="portal-notifications-placeholder" role="status">
      <span className="sr-only">{copy.loading}</span>
      <div aria-hidden="true" className="portal-notification-skeleton">
        <p className="portal-notifications-count"><span className="portal-notification-skeleton-count" /></p>
        <ul>
          {[0, 1].map((row) => <li key={row} className="portal-notification-row" data-unread={row === 0 || undefined}>
            <span className="portal-notification-icon"><span className="portal-notification-skeleton-glyph" /></span>
            <span className="portal-notification-skeleton-lines"><span /><span /></span>
            <span className="portal-shell-icon portal-notification-skeleton-action"><span /></span>
          </li>)}
        </ul>
      </div>
    </div>}
    {error && <div role="status">
      <p>{error === 'forbidden' ? copy.notAvailable : feed ? copy.refreshFailed : copy.failure}</p>
      {error === 'failed' && <Button variant="ghost" onClick={refresh}>{copy.retry}</Button>}
    </div>}
    {feed && <>
      <p className={feed.meta.unread_count > 0 ? 'portal-notifications-count' : 'sr-only'} role="status">
        {copy.unread(feed.meta.unread_count)}
      </p>
      {feed.data.length === 0 ? <div className="portal-notification-empty">
        <span className="portal-notification-icon"><BellOffIcon aria-hidden="true" size={18} /></span>
        <strong>{copy.empty}</strong>
        <p>{copy.emptyHint}</p>
      </div> : <ul>
        {feed.data.map((item) => <li key={item.id} className="portal-notification-row" data-unread={item.read_at ? undefined : true}>
          <span className="portal-notification-icon"><KeyRoundIcon aria-hidden="true" size={16} /></span>
          <div>
            <Link to={reviewHref} onClick={onNavigate}>{copy.accessRequest}</Link>
            <time dateTime={item.created_at}>{dates.format(new Date(item.created_at))}</time>
          </div>
          {!item.read_at && <Button variant="ghost" className="portal-shell-icon" aria-label={copy.markRead}
            disabled={pending !== undefined} onClick={() => void markRead(item.id)}><CheckIcon size={16} aria-hidden="true" /></Button>}
        </li>)}
      </ul>}
      {markFailed && <p role="alert">{copy.markFailed}</p>}
      <PortalPushControls locale={locale} configuration={pushConfiguration} setConfiguration={setPushConfiguration} />
    </>}
  </div>;
}
