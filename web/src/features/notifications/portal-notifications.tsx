import { BellOffIcon, CheckIcon, KeyRoundIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { notificationsCopy } from '@/locales/notifications';
import type { Locale } from '@/locales';
import type { NotificationPage } from './notifications-api';
import { PortalPushControls, type PushConfiguration } from './portal-push-controls';
import type { PortalInbox } from './use-portal-inbox';
import './portal-notifications.css';

export function PortalNotifications({ locale, reviewHref, onNavigate, feed, inbox, pushConfiguration, setPushConfiguration }: {
  inbox: PortalInbox;
  locale: Locale;
  reviewHref: string;
  onNavigate: () => void;
  feed?: NotificationPage;
  pushConfiguration?: PushConfiguration;
  setPushConfiguration: (value: PushConfiguration | undefined) => void;
}) {
  const copy = notificationsCopy[locale];
  const { error, markFailed, pending, refresh, markRead } = inbox;
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return <div className="portal-notifications-feed">
    {!feed && !error && <div className="portal-notifications-placeholder" role="status">
      <span className="sr-only">{copy.loading}</span>
      <div aria-hidden="true" className="portal-notification-skeleton">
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
