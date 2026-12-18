import { accountLayoutCopy, accountSessionsCopy as copy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { Laptop, RefreshCwIcon, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { AccountCardHeading } from './account-card-heading';
import { AccountPendingRows } from './account-page-skeleton';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { listAccountSessions, revokeAccountSession, type AccountSession } from '../api/sessions-api';

type Failure = 'loadFailed' | 'revokeFailed' | 'unavailable' | 'stale' | 'forbidden' | 'csrf' | 'limited';

function sessionError(error: unknown, fallback: 'loadFailed' | 'revokeFailed'): Failure {
  switch (error instanceof ApiHttpError ? error.status : undefined) {
    case 403: return 'forbidden';
    case 404:
    case 409: return fallback === 'revokeFailed' ? 'stale' : fallback;
    case 419: return 'csrf';
    case 429: return 'limited';
    case 503: return 'unavailable';
    default: return fallback;
  }
}

export function SessionsPanel({ locale, expireSession, controlsDisabled, revoking, runRevoke }: {
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  revoking: boolean;
  runRevoke: (revoke: () => Promise<void>) => Promise<void>;
}) {
  const t = copy[locale];
  const layout = accountLayoutCopy[locale];
  const description = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [sessions, setSessions] = useState<AccountSession[]>();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Failure>();
  const [selected, setSelected] = useState<AccountSession>();
  const [feedback, setFeedback] = useState<Failure>();
  const expireFromList = useEffectEvent(() => expireSession());
  const timeZone = useDisplayTimeZone();
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });
  const blocked = controlsDisabled || loading;
  const needsRefresh = feedback === 'stale' || feedback === 'unavailable';

  useEffect(() => {
    const controller = new AbortController();
    listAccountSessions(controller.signal).then((data) => {
      if (!controller.signal.aborted) setSessions(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && error.status === 401) expireFromList();
      else setLoadError(sessionError(error, 'loadFailed'));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  function refresh() {
    if (blocked) return;
    setLoading(true);
    setLoadError(undefined);
    setSelected(undefined);
    setFeedback(undefined);
    setAttempt((value) => value + 1);
  }

  function confirmRevoke() {
    const token = selected?.session_token;
    if (blocked || needsRefresh || loadError || !token || selected.is_current) return;
    void runRevoke(async () => {
      setFeedback(undefined);
      try {
        await revokeAccountSession({ session_token: token });
        setSessions((rows) => rows?.filter((row) => row.session_token !== token));
        setSelected(undefined);
        toast.success(t.ended, { id: 'account-session-end' });
        requestAnimationFrame(() => title.current?.focus());
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 401) expireSession();
        else {
          const failure = sessionError(error, 'revokeFailed');
          setFeedback(failure);
          if (failure !== 'stale' && failure !== 'unavailable') {
            toast.error(errorText(failure), { id: 'account-session-end' });
          }
        }
      }
    });
  }

  function errorText(error: Failure) {
    return error === 'forbidden' || error === 'csrf' || error === 'limited'
      ? authCopy[locale][error]
      : t[error];
  }

  return <section className="ui-panel account-sessions" aria-labelledby={titleId}>
    <AccountCardHeading icon={Laptop} id={titleId} titleRef={title} title={t.heading} description={layout.sessionDescription}
      action={<Button variant="secondary" className="account-sessions-refresh" aria-label={loadError ? t.retryList : t.refresh}
        title={loadError ? t.retryList : t.refresh} aria-disabled={blocked} onClick={refresh}>
        <RefreshCwIcon size={16} aria-hidden="true" /><span>{loadError ? t.retryList : t.refresh}</span>
      </Button>} />
    <p className="sr-only" role="status">{loading ? t.loading : revoking ? t.revoking : ''}</p>
    {loadError && <Alert variant="destructive"><AlertDescription>{errorText(loadError)}</AlertDescription></Alert>}
    {!sessions && loading && <AccountPendingRows />}
    {sessions?.length === 0 && <p className="ui-muted">{t.empty}</p>}
    {!!sessions?.length && <ul role="list">
      {sessions.map((session) => {
        const browser = session.device_label || t.unknown;
        const DeviceIcon = /iphone|android|mobile|ipad|ios/i.test(browser) ? Smartphone : Laptop;
        return <li key={session.session_token ?? 'current'} className="account-row">
          <span className="account-row-icon"><DeviceIcon aria-hidden="true" /></span>
          <span className="account-row-copy"><strong>{browser}</strong>
            <small><span className="account-session-last-label">{t.lastActive}{' '}</span><time aria-label={t.lastActive + ' ' + dateTime.format(new Date(session.last_active_at))}
              dateTime={session.last_active_at}>{dateTime.format(new Date(session.last_active_at))}</time></small></span>
          {session.is_current ? <span className="shrink-0 text-xs font-semibold">{t.current}</span> : session.session_token &&
            <Button className="account-danger" variant="secondary"
              aria-label={`${t.revoke} · ${browser}`} disabled={blocked || !!loadError || needsRefresh}
              onClick={(event) => { trigger.current = event.currentTarget; setSelected(session); setFeedback(undefined); }}>{t.revoke}</Button>}
        </li>;
      })}
    </ul>}
    {!loading && !loadError && sessions?.length === 1 && sessions[0]?.is_current && <p className="account-session-empty ui-muted">{layout.noOtherSessions}</p>}
    <Dialog open={!!selected} onOpenChange={(open) => { if (!open && !revoking) setSelected(undefined); }}>
      <DialogContent className="account-session-confirm" role="alertdialog" aria-describedby={description}
        onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); (trigger.current?.isConnected ? trigger.current : title.current)?.focus(); }}>
        <DialogHeader title={selected ? layout.sessionEndTitle(selected.device_label || t.unknown) : t.revoke} closeLabel={layout.close} />
        <div className="account-dialog-body">
          <DialogDescription id={description}>{t.confirm}</DialogDescription>
          {selected && <div className="account-session-confirm-device">
            <span className="account-row-icon">
              {/iphone|android|mobile|ipad|ios/i.test(selected.device_label ?? '') ? <Smartphone aria-hidden="true" /> : <Laptop aria-hidden="true" />}
            </span>
            <span className="account-row-copy"><strong>{selected.device_label || t.unknown}</strong>
              <small>{t.lastActive}{' '}<time dateTime={selected.last_active_at}>{dateTime.format(new Date(selected.last_active_at))}</time></small>
            </span>
          </div>}
          {needsRefresh && <Alert variant="destructive" className="mt-2"><AlertDescription>{errorText(feedback)}</AlertDescription></Alert>}
          <div className="account-dialog-footer">
            <Button ref={cancel} variant="secondary" disabled={revoking} onClick={() => {
              setSelected(undefined); if (!needsRefresh) setFeedback(undefined);
            }}>{t.cancel}</Button>
            <Button className="account-destructive-primary" disabled={blocked || needsRefresh}
              onClick={confirmRevoke}>{feedback && !needsRefresh ? t.retryRevoke : t.submit}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    {!selected && needsRefresh && <Alert variant="destructive"><AlertDescription>{errorText(feedback)}</AlertDescription></Alert>}
  </section>;
}
