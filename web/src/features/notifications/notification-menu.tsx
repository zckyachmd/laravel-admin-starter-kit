import { factorRecoveryNotification, recoveryNotificationHasAction } from './factor-recovery-notification';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { BellIcon, BellOffIcon, DownloadIcon, InfoIcon, KeyRoundIcon, MailPlusIcon } from 'lucide-react';
import { PortalLink, usePortalNavigate } from '@/lib/portal-routing';
import { Button } from '@/components/ui/button';
import { notificationsCopy } from '@/locales/notifications';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { WebPushControls } from './web-push-controls';
import { useNotificationPages } from './use-notification-pages';
import type { NotificationInbox } from './use-notification-inbox';
import { downloadFromNotification, exportNotification } from './export-notification';
import { informationalNotificationTitle, invitedTeamNotice, type InboxNotification } from './notification-detail';
import './notification-menu.css';

function NotificationList({ children, count, endLabel, more }: {
  children: ReactNode; count: number; endLabel: string; more?: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [atEnd, setAtEnd] = useState(false);

  const measure = useCallback(() => {
    const node = list.current;
    if (!node || !rows.current) return;
    const overflowing = rows.current.offsetHeight - node.clientHeight > 1;
    setOverflow(overflowing);
    const remaining = node.scrollHeight - node.clientHeight;
    setAtEnd(overflowing && node.scrollTop > 0 && remaining - node.scrollTop <= 1);
  }, []);

  useEffect(() => {
    const node = list.current;
    if (!node) return;
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(node);
    if (rows.current) resize.observe(rows.current);
    return () => resize.disconnect();
  }, [count, measure]);

  return <div ref={list} className="portal-notification-list" onScroll={measure}>
    <ul ref={rows}>{children}</ul>
    {more ?? (overflow && <footer className="portal-notification-list-end" aria-hidden={!atEnd} data-visible={atEnd}>{endLabel}</footer>)}
  </div>;
}

export function NotificationMenu({ accountId, locale, reviewHref, exportHref, recoveryHref, onNavigate, openDetail, inbox, webPushEnabled }: {
  accountId: string;
  inbox: NotificationInbox;
  webPushEnabled: boolean;
  locale: Locale;
  reviewHref: string;
  exportHref?: string;
  recoveryHref?: string;
  onNavigate: () => void;
  openDetail: (item: InboxNotification) => void;
}) {
  const copy = notificationsCopy[locale];
  const go = usePortalNavigate();
  const { error, markFailed, refresh, markRead, feed, webPushConfiguration, setWebPushConfiguration } = inbox;
  const tabId = useId();
  const [tab, setView] = useState<'all' | 'unread'>('all');
  const { items: visible, cursor, pending, failed, load } = useNotificationPages(inbox, tab);
  const loaded = feed !== undefined;
  const unreadCount = feed?.meta.unread_count ?? 0;
  const tabs = ['all', 'unread'] as const;

  function selectTab(next: typeof tab) {
    if (next === tab) return;
    setView(next);
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = event.key === 'Home' ? 'all' : event.key === 'End' ? 'unread' : tab === 'all' ? 'unread' : 'all';
    selectTab(next);
    document.getElementById(`${tabId}-${next}`)?.focus();
  }

  const timeZone = useDisplayTimeZone();
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });
  return <div className="portal-notifications-feed">
    <div className="portal-notification-tabs" role="tablist" aria-label={copy.filters}>
      {tabs.map((value) => <button key={value} id={`${tabId}-${value}`} type="button" role="tab"
        aria-selected={tab === value} aria-controls={`${tabId}-panel-${value}`} tabIndex={tab === value ? 0 : -1}
        onClick={() => selectTab(value)} onKeyDown={moveTab}>
        {value === 'all' ? copy.all : <>{copy.unreadTab}
          {unreadCount > 0 && <span className="portal-notification-tab-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </>}
      </button>)}
    </div>
    {tabs.map((value) => <div key={value} id={`${tabId}-panel-${value}`} role="tabpanel"
      aria-labelledby={`${tabId}-${value}`} tabIndex={visible?.length ? undefined : 0} hidden={value !== tab}>
      {value === tab && <>
        {!visible && !error && !failed && <div className="portal-notifications-placeholder" role="status">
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
        {failed && !visible && <div className="portal-notification-message" role="status">
          <p>{copy.failure}</p>
          <Button variant="ghost" onClick={() => load()}>{copy.retry}</Button>
        </div>}
        {error && <div className="portal-notification-message" role="status">
          <p>{error === 'forbidden' ? copy.notAvailable : feed ? copy.refreshFailed : copy.failure}</p>
          {error === 'failed' && <Button variant="ghost" onClick={refresh}>{copy.retry}</Button>}
        </div>}
        {visible && <>
          {visible.length === 0 ? <div className="portal-notification-empty">
            <span className="portal-notification-icon">{tab === 'unread' ? <BellIcon aria-hidden="true" size={18} /> : <BellOffIcon aria-hidden="true" size={18} />}</span>
            <strong>{tab === 'all' ? copy.empty : copy.unreadEmpty}</strong>
            {tab === 'all' && <p>{copy.emptyHint}</p>}
          </div> : <NotificationList count={visible.length} endLabel={copy.listEnd} more={cursor ? (
            <div className="flex justify-center py-1">
              <Button type="button" variant="ghost" disabled={pending} onClick={() => load(cursor)}>
                {pending ? copy.loadingMore : failed ? copy.retry : copy.loadMore}
              </Button>
            </div>
          ) : undefined}>
            {visible.map((item) => {
              const exportNotice = exportNotification(item, locale, timeZone);
              const recoveryNotice = factorRecoveryNotification(item, locale);
              const link = recoveryNotificationHasAction(item) && recoveryHref ? recoveryHref
                : exportNotice && exportHref ? exportHref : item.type === 'portal_access_request_submitted' ? reviewHref : undefined;
              const choose = () => { if (!item.read_at) void markRead(item.id); onNavigate(); };
              const content = <>
                <span className="portal-notification-icon">{exportNotice ? <DownloadIcon aria-hidden="true" size={16} /> : invitedTeamNotice(item) ? <MailPlusIcon aria-hidden="true" size={16} />
                  : recoveryNotice ? <KeyRoundIcon aria-hidden="true" size={16} /> : <InfoIcon aria-hidden="true" size={16} />}</span>
                <span className="portal-notification-summary">
                  <span>{exportNotice?.title ?? (item.type === 'portal_access_request_submitted' ? copy.accessRequest : informationalNotificationTitle(item, locale))}</span>
                  <span className="portal-notification-meta">
                    {exportNotice?.detail ? exportNotice.detail : <time dateTime={item.created_at}>{dates.format(new Date(item.created_at))}</time>}
                    {!item.read_at && <span className="portal-notification-read-state"><span aria-hidden="true"> · </span>{' '}{copy.unreadTab}</span>}
                  </span>
                </span>
              </>;
              return <li key={item.id} className="portal-notification-row" data-unread={item.read_at ? undefined : true}>
                {exportNotice && (exportNotice.downloadable || !exportHref) ? <button type="button" className="portal-notification-link portal-notification-export" onClick={() => {
                  if (exportNotification(item, locale, timeZone)?.downloadable) void downloadFromNotification(item.id, locale);
                  else if (exportHref) void go(exportHref);
                  choose();
                }}>{content}</button> : (
                  link ? <PortalLink to={link} onClick={choose} className="portal-notification-link">{content}</PortalLink>
                    : <button type="button" className="portal-notification-link portal-notification-info" onClick={() => {
                      choose(); openDetail(item);
                    }}>{content}</button>
                )}
              </li>;
            })}
          </NotificationList>}
          {markFailed && <Alert variant="destructive"><AlertDescription>{copy.markFailed}</AlertDescription></Alert>}
        </>}
      </>}
    </div>)}
    {loaded && webPushEnabled && <WebPushControls accountId={accountId} locale={locale} configuration={webPushConfiguration} setConfiguration={setWebPushConfiguration} />}
  </div>;
}
