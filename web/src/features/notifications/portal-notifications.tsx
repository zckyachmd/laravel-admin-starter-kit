import { useId, useState, type KeyboardEvent } from 'react';
import { BellIcon, BellOffIcon, KeyRoundIcon } from 'lucide-react';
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
  const { error, markFailed, refresh, markRead } = inbox;
  const tabId = useId();
  const [tab, setView] = useState<'all' | 'unread'>('all');
  const visible = feed?.data.filter((item) => tab === 'all' || !item.read_at);
  const loaded = feed !== undefined;
  const tabs = ['all', 'unread'] as const;

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = event.key === 'Home' ? 'all' : event.key === 'End' ? 'unread' : tab === 'all' ? 'unread' : 'all';
    setView(next);
    document.getElementById(`${tabId}-${next}`)?.focus();
  }

  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return <div className="portal-notifications-feed">
    <div className="portal-notification-tabs" role="tablist" aria-label={copy.filters}>
      {tabs.map((value) => <button key={value} id={`${tabId}-${value}`} type="button" role="tab"
        aria-selected={tab === value} aria-controls={`${tabId}-panel-${value}`} tabIndex={tab === value ? 0 : -1}
        onClick={() => setView(value)} onKeyDown={moveTab}>
        {value === 'all' ? copy.all : copy.unreadTab}
      </button>)}
    </div>
    {tabs.map((value) => <div key={value} id={`${tabId}-panel-${value}`} role="tabpanel"
      aria-labelledby={`${tabId}-${value}`} className="portal-notification-tab-panel" hidden={value !== tab}>
      {value === tab && <>
        {!feed && !error && <div className="portal-notifications-placeholder" role="status">
          <span className="sr-only">{copy.loading}</span>
          <div aria-hidden="true" className="portal-notification-skeleton">
            <ul>
              {[0, 1].map((row) => <li key={row} className="portal-notification-row portal-notification-placeholder-row">
                <span className="portal-notification-icon"><span className="portal-notification-skeleton-glyph" /></span>
                <span className="portal-notification-skeleton-lines"><span /><span /></span>
              </li>)}
            </ul>
          </div>
        </div>}
        {error && <div role="status">
          <p>{error === 'forbidden' ? copy.notAvailable : feed ? copy.refreshFailed : copy.failure}</p>
          {error === 'failed' && <Button variant="ghost" onClick={refresh}>{copy.retry}</Button>}
        </div>}
        {loaded && <>
          {visible?.length === 0 ? <div className="portal-notification-empty">
            <span className="portal-notification-icon">{tab === 'unread' ? <BellIcon aria-hidden="true" size={18} /> : <BellOffIcon aria-hidden="true" size={18} />}</span>
            <strong>{tab === 'all' ? copy.empty : feed.meta.unread_count > 0 ? copy.unreadOlder : copy.unreadEmpty}</strong>
            {tab === 'all' || feed.meta.unread_count === 0 ? <p>{tab === 'unread' ? copy.unreadEmptyHint : copy.emptyHint}</p> : null}
          </div> : <ul className="portal-notification-list">
            {visible?.map((item) => <li key={item.id} className="portal-notification-row" data-unread={item.read_at ? undefined : true}>
              <Link to={reviewHref} onClick={() => {
                if (!item.read_at) void markRead(item.id);
                onNavigate();
              }} className="portal-notification-link">
                <span className="portal-notification-icon"><KeyRoundIcon aria-hidden="true" size={16} /></span>
                <span className="portal-notification-summary">
                  <span>{copy.accessRequest}</span>
                  <time dateTime={item.created_at}>{dates.format(new Date(item.created_at))}</time>
                </span>
                {!item.read_at && <span className="portal-notification-unread-dot" aria-hidden="true" />}
              </Link>
            </li>)}
          </ul>}
          {markFailed && <p role="alert">{copy.markFailed}</p>}
        </>}
      </>}
    </div>)}
    {loaded && <PortalPushControls locale={locale} configuration={pushConfiguration} setConfiguration={setPushConfiguration} />}
  </div>;
}
