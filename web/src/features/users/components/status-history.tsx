import { ArrowRightIcon, ChevronDownIcon, ChevronRightIcon, CircleAlertIcon, KeyRoundIcon, UserRoundIcon, UsersRoundIcon, XIcon } from 'lucide-react';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiHttpError } from '@/lib/api/errors';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { directoryUi, usersDirectoryCopy } from '@/locales/users';
import { listUserHistory, statusReasons, type UserHistoryPage } from '../api/users-api';
import { userHistoryCopy as enHistory } from '@/locales/en/user-history';
import { userHistoryCopy as idHistory } from '@/locales/id/user-history';
import './status-history.css';


type Entry = UserHistoryPage['data'][number];
type State = {
  entries: Entry[];
  meta?: UserHistoryPage['meta'];
  pending: boolean;
  failed?: 'failed' | 'forbidden' | 'missing' | 'restart';
};
type Props = { id: string; user: { id: string; name: string; email?: string }; locale: Locale; expireSession: () => void; onDetailOpenChange?: (open: boolean) => void };

export function StatusHistory(props: Props) {
  return <History key={props.user.id} {...props} />;
}

export function HistoryLoadingRows() {
  return <ul className="status-history-list" aria-hidden="true">
    {[0, 1].map((row) => <li key={row}><div className="status-history-item status-history-loading-row">
      <Skeleton className="size-[17px]" />
      <div className="grid min-w-0 gap-1"><Skeleton className="h-3 w-20 max-w-full" /><Skeleton className="h-4 w-32 max-w-full" /></div>
      <Skeleton className="h-3 w-10" />
      <Skeleton className="size-[15px]" />
    </div></li>)}
  </ul>;
}

function History({ id, user, locale, expireSession, onDetailOpenChange }: Props) {
  const directory = usersDirectoryCopy[locale];
  const ui = directoryUi[locale];
  const t = locale === 'id' ? idHistory : enHistory;
  const [state, setState] = useState<State>({ entries: [], pending: true });
  const [selected, setSelected] = useState<Entry>();
  const [endSeen, setEndSeen] = useState(false);
  const request = useRef<AbortController | null>(null);
  const section = useRef<HTMLElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const endMarker = useRef<HTMLLIElement>(null);
  const lastScrollInput = useRef(-Infinity);
  const opener = useRef<HTMLButtonElement>(null);
  const userId = user.id;

  const load = useCallback((cursor?: string) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    lastScrollInput.current = -Infinity;
    if (!cursor) setEndSeen(false);
    setState((previous) => ({ ...previous, pending: true, failed: undefined }));
    void listUserHistory(userId, cursor, controller.signal).then(({ data, meta }) => {
      if (controller.signal.aborted) return;
      setState((previous) => {
        const entries = cursor ? [...previous.entries] : [];
        const seen = new Set(entries.map((entry) => entry.id));
        for (const entry of data) {
          if (seen.has(entry.id)) continue;
          seen.add(entry.id);
          entries.push(entry);
        }
        return { entries, meta, pending: false };
      });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expireSession();
      if (status === 401 || status === 403 || status === 404) {
        setState({ entries: [], pending: false, failed: status === 404 ? 'missing' : 'forbidden' });
        setSelected(undefined);
        onDetailOpenChange?.(false);
      } else if (status === 422 && cursor) {
        // A rejected cursor may mean the event or reason permissions changed.
        setState({ entries: [], pending: false, failed: 'restart' });
        setSelected(undefined);
        onDetailOpenChange?.(false);
      } else setState((previous) => ({ ...previous, pending: false, failed: 'failed' }));
    }).finally(() => {
      if (request.current === controller) request.current = null;
    });
  }, [userId, expireSession, onDetailOpenChange]);
  const loadInitial = useEffectEvent(() => load());
  const releaseDetail = useEffectEvent(() => onDetailOpenChange?.(false));

  useEffect(() => {
    loadInitial();
    return () => {
      request.current?.abort();
      request.current = null;
      releaseDetail();
    };
  }, []);

  const next = state.meta?.next_cursor ?? undefined;
  const completed = Boolean(state.meta && !next && state.entries.length);
  const onHistoryScroll = useEffectEvent((body: HTMLElement, userScroll: boolean) => {
    if (selected || state.pending || state.failed) return;
    const end = footer.current;
    if (next && end && end.getBoundingClientRect().top <= body.getBoundingClientRect().bottom + 64) {
      load(next);
    } else if (completed && userScroll && body.scrollHeight - body.clientHeight - body.scrollTop <= 1) {
      setEndSeen(true);
    }
  });
  useEffect(() => {
    const body = section.current?.closest<HTMLElement>('[data-dialog-scroll-body]');
    if (!body) return;

    // Browsers also emit trusted scroll events for focus restoration and layout.
    // Require a downward input in this scroll container as well as real movement.
    let previous = body.scrollTop;
    let touchY: number | undefined;
    const remember = (event: Event) => { if (event.isTrusted) lastScrollInput.current = performance.now(); };
    const wheel = (event: WheelEvent) => { if (event.deltaY > 0 && !event.ctrlKey) remember(event); };
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) return;
      if (['ArrowDown', 'PageDown', 'End'].includes(event.key) || (event.key === ' ' && event.target === body)) remember(event);
    };
    const touchStart = (event: TouchEvent) => { touchY = event.touches.length === 1 ? event.touches[0]?.clientY : undefined; };
    const touchMove = (event: TouchEvent) => {
      const y = event.touches.length === 1 ? event.touches[0]?.clientY : undefined;
      if (y !== undefined && touchY !== undefined && y < touchY) remember(event);
      touchY = y;
    };
    const scroll = () => {
      const current = body.scrollTop;
      const down = current > previous;
      previous = current;
      if (down) onHistoryScroll(body, performance.now() - lastScrollInput.current < 1_000);
    };

    body.addEventListener('wheel', wheel, { passive: true });
    body.addEventListener('keydown', key);
    body.addEventListener('touchstart', touchStart, { passive: true });
    body.addEventListener('touchmove', touchMove, { passive: true });
    body.addEventListener('scroll', scroll, { passive: true });
    return () => {
      body.removeEventListener('wheel', wheel);
      body.removeEventListener('keydown', key);
      body.removeEventListener('touchstart', touchStart);
      body.removeEventListener('touchmove', touchMove);
      body.removeEventListener('scroll', scroll);
    };
  }, []);

  useLayoutEffect(() => {
    const body = section.current?.closest<HTMLElement>('[data-dialog-scroll-body]');
    const note = endMarker.current;
    if (!endSeen || !body || !note) return;
    const remaining = body.scrollHeight - body.clientHeight - body.scrollTop;
    // Reveal the new line if the reader is still at the old end.
    if (remaining > 0 && remaining <= note.offsetHeight + 2) body.scrollTop += remaining;
  }, [endSeen]);

  const timeZone = useDisplayTimeZone();
  const date = new Intl.DateTimeFormat(locale, {
    timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
  const shortDate = new Intl.DateTimeFormat(locale, { timeZone, month: 'short', day: 'numeric' });
  const label = (disabled: boolean) => disabled ? directory.disabled : directory.active;
  function eventTitle(entry: Entry) {
    if (entry.event === 'status_changed') {
      const status = entry.changes?.find((change) => change.field === 'is_disabled')?.after;
      return status === true ? t.disabled : status === false ? t.enabled : t.statusChanged;
    }
    if (entry.event === 'team_member_added') return t.teamMemberAdded;
    return entry.event === 'sessions_ended' ? t.sessionsEnded : t.verificationRequested;
  }

  const contextLabel = (entry: Entry) => entry.context === 'teams' && entry.team_name
    ? t.teams + ' · ' + entry.team_name
    : t[entry.context];
  const reason = statusReasons.find((reason) => reason === selected?.reason);
  const closeEvent = useCallback(() => {
    setSelected(undefined);
    onDetailOpenChange?.(false);
  }, [onDetailOpenChange]);
  useLayoutEffect(() => {
    if (!selected) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      // The event dialog owns Escape while open, before the drawer's document listener.
      event.preventDefault();
      event.stopPropagation();
      closeEvent();
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [closeEvent, selected]);
  const initial = !state.meta && state.pending;

  return <>{initial && <p className="sr-only" role="status">{t.loading}</p>}<section id={id} className="users-history status-history" ref={section} aria-busy={state.pending}>
    {initial && <HistoryLoadingRows />}
    {state.entries.length > 0 && <ol className="status-history-list">
      {state.entries.map((entry) => {
        const Icon = entry.context === 'teams' ? UsersRoundIcon : entry.context === 'security' ? KeyRoundIcon : UserRoundIcon;
        return <li key={entry.id}>
          <button type="button" className="status-history-item" onClick={(event) => {
            opener.current = event.currentTarget;
            setSelected(entry);
            onDetailOpenChange?.(true);
          }} aria-haspopup="dialog">
            <Icon className="status-history-icon" size={17} aria-hidden="true" />
            <span><small>{contextLabel(entry)}</small><strong>{eventTitle(entry)}</strong></span>
            <time className="status-history-short-date" dateTime={entry.occurred_at}>{shortDate.format(new Date(entry.occurred_at))}</time>
            <ChevronRightIcon size={15} aria-hidden="true" className="status-history-chevron" />
          </button>
        </li>;
      })}
      {completed && endSeen && <li className="status-history-end" ref={endMarker}><span role="status">{t.end}</span></li>}
    </ol>}
    <div className="status-history-footer" ref={footer}>
      {state.pending && !initial && <p className="ui-muted" role="status">{t.loading}</p>}
      {!state.pending && state.meta && !state.entries.length && !state.failed && <p className="ui-muted" role="status">{t.empty}</p>}
      {state.failed && <Alert variant="destructive"><CircleAlertIcon aria-hidden="true" />
        <AlertDescription>{state.failed === 'forbidden' ? authCopy[locale].forbidden
          : state.failed === 'missing' ? t.missing : state.failed === 'restart' ? t.expired : t.failed}</AlertDescription>
      </Alert>}
      {state.failed === 'restart' ? <Button variant="secondary" onClick={() => load()}>{t.restart}</Button>
        : state.failed === 'failed' ? <Button variant="secondary" onClick={() => load(next)}>{t.retry}</Button>
        : next && <Button variant="ghost" disabled={state.pending} onClick={() => load(next)}>{t.load}</Button>}
    </div>
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) closeEvent(); }}>
      {selected && <DialogContent layer="above-drawer" className="status-history-dialog" onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      }}>
        <header className="ui-dialog-header status-history-dialog-heading">
          <div><DialogDescription>{contextLabel(selected)}</DialogDescription>
            <DialogTitle className="ui-dialog-title">{eventTitle(selected)}</DialogTitle></div>
          <DialogClose className="ui-dialog-icon" type="button" aria-label={t.closeDetails}><XIcon aria-hidden="true" /></DialogClose>
        </header>
        <div className="status-history-dialog-body" data-dialog-scroll-body="">
          <dl className="status-history-facts">
            <div><dt>{t.when}</dt><dd><time dateTime={selected.occurred_at}>{date.format(new Date(selected.occurred_at))}</time></dd></div>
            <div><dt>{t.actor}</dt><dd>{selected.actor_name ?? t.unknownActor}</dd></div>
            <div><dt>{t.account}</dt><dd>{user.name}</dd></div>
            {user.email && <div><dt>{t.email}</dt><dd>{user.email}</dd></div>}
          </dl>
          {selected.reason_detail && <section className="status-history-dialog-section">
            <h4>{t.reason}{reason ? ' · ' + ui.reasons[reason] : ''}</h4>
            <p>{selected.reason_detail}</p>
          </section>}
          {selected.sessions_ended !== undefined && <section className="status-history-dialog-section">
            <h4>{t.outcome}</h4><p>{t.sessionCount(selected.sessions_ended)}</p>
          </section>}
          {!!selected.changes?.length && <details className="status-history-dialog-section status-history-changes">
            <summary><span>{t.changes}</span><span className="status-history-count">{selected.changes.length}</span><ChevronDownIcon size={14} aria-hidden="true" /></summary>
            <div className="status-history-change-list">
              {selected.changes.map((change) => <div className="status-history-change" key={change.field}>
                <h5>{t.accountStatus}</h5>
                <dl className="status-history-transition">
                  <div><dt>{t.before}</dt><dd>{label(change.before)}</dd></div>
                  <ArrowRightIcon size={14} aria-hidden="true" />
                  <div><dt>{t.after}</dt><dd>{label(change.after)}</dd></div>
                </dl>
              </div>)}
            </div>
          </details>}
        </div>
        <footer className="status-history-dialog-footer">
          <DialogClose asChild><Button variant="secondary">{t.close}</Button></DialogClose>
        </footer>
      </DialogContent>}
    </Dialog>
  </section></>;
}
