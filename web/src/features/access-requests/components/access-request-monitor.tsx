import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { InlineConfirmation } from '@/components/inline-confirmation';
import { ApiHttpError } from '@/lib/api/errors';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { accessRequestCopy, accessRequestDate } from '@/locales/access-requests';
import { TeamAccessRequests } from './team-access-requests';
import { listAccessRequests, resolveAccessRequest, type AccessRequestPage, type AccessRequestStatus } from '../api/access-requests-api';

type Result = {
  key: string;
  data?: AccessRequestPage;
  error?: boolean;
};
type Selection = { status: AccessRequestStatus; page: number };

export function AccessRequestMonitor(props: { accountId: string; locale: Locale; expireSession: () => void; teamId?: string }) {
  return props.teamId === undefined ? <InstanceAccessRequestMonitor {...props} /> : <TeamAccessRequests key={`${props.accountId}:${props.teamId}`} {...props} teamId={props.teamId} />;
}

function InstanceAccessRequestMonitor({ accountId, locale, expireSession, teamId }: {
  accountId: string; locale: Locale; expireSession: () => void; teamId?: string;
}) {
  const timeZone = useDisplayTimeZone();
  const t = accessRequestCopy[locale];
  const title = useId();
  const [selection, setSelection] = useState<Selection>({ status: 'pending', page: 1 });
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result>();
  const [available, setAvailable] = useState(false);
  const [confirm, setConfirm] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'resolveFailed'>();
  const mutation = useRef<AbortController>(null);
  const expire = useRef(expireSession);
  useEffect(() => { expire.current = expireSession; }, [expireSession]);
  const key = `${teamId ?? "instance"}:${selection.status}:${selection.page}:${reload}`;
  const currentKey = useRef(key);
  useLayoutEffect(() => { currentKey.current = key; }, [key]);
  const currentResult = result?.key === key ? result : undefined;
  const loading = !currentResult;
  const data = currentResult?.data;
  const hasError = currentResult?.error;

  useEffect(() => {
    const controller = new AbortController();
    listAccessRequests(selection.status, selection.page, controller.signal, teamId).then((next) => {
      if (controller.signal.aborted || currentKey.current !== key) return;
      setAvailable(true);
      if (selection.page > next.meta.last_page) {
        setSelection((current) => current === selection ? { ...current, page: Math.max(1, next.meta.last_page) } : current);
        return;
      }
      setResult({ key, data: next });
    }).catch((error: unknown) => {
      if (controller.signal.aborted || currentKey.current !== key) return;
      if (error instanceof ApiHttpError && [401, 403, 404].includes(error.status)) {
        setAvailable(false);
        if (error.status === 401) expire.current();
        setResult({ key });
      } else setResult({ key, error: true });
    });
    return () => controller.abort();
  }, [key, selection, teamId]);
  useEffect(() => () => mutation.current?.abort(), []);

  function choose(next: Selection) {
    if (busy) return;
    setConfirm(undefined);
    setFeedback(undefined);
    setSelection(next);
  }

  function refresh() {
    setConfirm(undefined);
    setFeedback(undefined);
    setReload((current) => current + 1);
  }

  async function resolve(id: number) {
    if (mutation.current || !data?.data.some((item) => item.id === id && item.status === 'pending')) return;
    const controller = new AbortController();
    mutation.current = controller;
    setBusy(true);
    setConfirm(undefined);
    setFeedback(undefined);
    try {
      await resolveAccessRequest(id, accountId, controller.signal, teamId);
      if (controller.signal.aborted) return;
      setReload((current) => current + 1);
      setFeedback('saved');
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expire.current();
      if (status === 401 || status === 403 || status === 404) setAvailable(false);
      else if (status === 409) setReload((current) => current + 1);
      else {
        setFeedback('resolveFailed');
        setResult({ key });
      }
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null;
        setBusy(false);
      }
    }
  }

  if (!available) return null;
  return (
    <section className="ui-panel mt-6 grid gap-4" aria-labelledby={title} aria-busy={busy || loading}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={title}>{teamId === undefined ? t.adminTitle : t.teamAdminTitle}</h2>
          <p>{t.adminDescription}</p>
        </div>
        <Button variant="secondary" disabled={busy || loading} onClick={refresh}>{t.refresh}</Button>
      </header>
      <label className="ui-field w-fit">
        <span>{t.filter}</span>
        <select className="ui-input" value={selection.status} disabled={busy}
          onChange={(event) => choose({ page: 1, status: event.target.value === 'resolved' ? 'resolved' : 'pending' })}>
          <option value="pending">{t.pending}</option>
          <option value="resolved">{t.resolved}</option>
        </select>
      </label>
      {loading && <p role="status">{t.checking}</p>}
      {feedback === 'saved' && <Alert role="status" variant="success" autoDismiss><AlertDescription>{t.saved}</AlertDescription></Alert>}
      {(hasError || feedback === 'resolveFailed') && <Alert variant="destructive">
        <AlertDescription>{feedback === 'resolveFailed' ? t.resolveFailed : t.loadFailed}</AlertDescription>
      </Alert>}
      {data?.data.length === 0 && <p>{selection.status === 'pending' ? t.emptyPending : t.emptyResolved}</p>}
      {!!data?.data.length && (
        <ul className="grid gap-3">
          {data.data.map((item) => (
            <li key={item.id} className="grid min-w-0 gap-2 rounded-xl border border-[var(--line)] p-4 wrap-anywhere">
              <div>
                <strong>{item.user.name}</strong>
                <p>{item.user.email}</p>
                <p className="text-sm text-muted-foreground">{item.user.email_verified === true ? t.emailVerified : t.emailNotVerified}</p>
              </div>
              <p className="whitespace-pre-wrap">{item.reason}</p>
              <p className="text-sm">
                {t.requestedAt}: <time dateTime={item.requested_at}>{accessRequestDate(locale, item.requested_at, timeZone)}</time>
                {item.resolved_at && <> · {t.resolvedAt}: <time dateTime={item.resolved_at}>{accessRequestDate(locale, item.resolved_at, timeZone)}</time></>}
              </p>
              {item.status === 'pending' && (confirm === item.id ? (
                <InlineConfirmation prompt={t.confirm}>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button onClick={() => void resolve(item.id)} disabled={busy}>{t.resolve}</Button>
                    <Button variant="secondary" onClick={() => setConfirm(undefined)} disabled={busy}>{t.cancel}</Button>
                  </div>
                </InlineConfirmation>
              ) : <Button variant="secondary" className="justify-self-start" onClick={() => setConfirm(item.id)} disabled={busy}>{t.resolve}</Button>)}
            </li>
          ))}
        </ul>
      )}
      {data && data.meta.last_page > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={busy || selection.page <= 1}
            onClick={() => choose({ ...selection, page: selection.page - 1 })}>{t.previous}</Button>
          <span>{t.page} {data.meta.current_page} / {data.meta.last_page}</span>
          <Button variant="secondary" disabled={busy || selection.page >= data.meta.last_page}
            onClick={() => choose({ ...selection, page: selection.page + 1 })}>{t.next}</Button>
        </div>
      )}
    </section>
  );
}
