import { useEffect, useEffectEvent, useState } from 'react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { directoryUi } from '@/locales/users';
import { auditTrailCopy as copy, auditEventLabel, auditFieldLabel } from '@/locales/audit-trail';

import { auditContinuation, listAuditTrail, type AuditPage } from './audit-trail-api';

const filters = ['all', 'changes', 'lifecycle'] as const;

type AuditTrailPageProps = { locale: Locale; expireSession: () => void; teamId?: number };

export function AuditTrailPage(props: AuditTrailPageProps) {
  return <ScopedAuditTrail key={props.teamId ?? 'instance'} {...props} />;
}

function ScopedAuditTrail({ locale, expireSession, teamId }: AuditTrailPageProps) {
  const t = copy[locale];
  const reasonCopy = directoryUi[locale];
  const [kind, setKind] = useState<'all' | 'changes' | 'lifecycle'>('all');
  const [result, setResult] = useState<AuditPage | 'failed' | 'forbidden'>();
  const [request, setRequest] = useState<{ attempt: number; cursor?: string }>({ attempt: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<'retry' | 'restart'>();
  const expire = useEffectEvent(expireSession);
  const timeZone = useDisplayTimeZone();
  const timestamp = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const { cursor } = request;
    function failed(restart = false) {
      if (cursor) setMoreError(restart ? 'restart' : 'retry');
      else setResult('failed');
    }
    queueMicrotask(() => {
      if (signal.aborted) return;
      void listAuditTrail(signal, teamId, cursor)
        .then(({ response, data }) => {
          if (signal.aborted) return;
          if (response.status === 401) { setResult('forbidden'); expire(); return; }
          if (response.status === 403 || response.status === 404) { setResult('forbidden'); return; }
          if (!data) {
            failed(response.status === 422);
            return;
          }
          try { auditContinuation(data, cursor); } catch { failed(true); return; }
          setResult((previous) => cursor && previous && typeof previous !== 'string'
            ? { ...data, data: [...previous.data, ...data.data] }
            : data);
        }).catch(() => {
          if (!signal.aborted) failed();
        }).finally(() => {
          if (!signal.aborted) setLoadingMore(false);
        });
    });
    return () => controller.abort();
  }, [request, teamId]);

  function reload() {
    setResult(undefined);
    setMoreError(undefined);
    setLoadingMore(false);
    setRequest((previous) => ({ attempt: previous.attempt + 1 }));
  }

  function loadMore(cursor: string) {
    if (loadingMore) return;
    setMoreError(undefined);
    setLoadingMore(true);
    setRequest((previous) => ({ attempt: previous.attempt + 1, cursor }));
  }

  function displayValue(value: unknown) {
    if (typeof value === 'boolean') return value ? t.yes : t.no;
    return typeof value === 'number' ? value : '—';
  }

  const continuation = typeof result !== 'string' && result?.has_more ? result.next_cursor : undefined;

  const visible = typeof result === 'object' ? result.data.filter((row) => kind === 'all'
    || (kind === 'changes') === ('before' in row || 'assigned' in row || row.event === 'user_sign_in_factor_disabled')) : [];

  return <>
    <h1 className="ui-title">{t.title}</h1>
    <p className="ui-muted">{t.description}</p>
    <section className="ui-panel mt-5 grid gap-3" aria-label={t.title}>
      {!result && <div role="status"><span className="sr-only">{t.loading}</span>
        {[0, 1, 2].map((row) => <div key={row} aria-hidden="true" className="my-3 h-5 w-3/4 rounded bg-[var(--line)] motion-safe:animate-pulse" />)}
      </div>}
      {result === 'forbidden' && <Alert variant="warning"><AlertDescription>{t.forbidden}</AlertDescription></Alert>}
      {result === 'failed' && <Alert variant="warning"><AlertDescription>{t.failed}</AlertDescription>
        <AlertAction><Button variant="secondary" onClick={reload}>{t.retry}</Button></AlertAction>
      </Alert>}
      {typeof result === 'object' && <>
        <div role="group" aria-label={t.filter} className="flex flex-wrap gap-1">
          {filters.map((value) => <Button key={value} variant={kind === value ? 'secondary' : 'ghost'}
            aria-pressed={kind === value} onClick={() => setKind(value)}>{t.filters[value]}</Button>)}
        </div>
        {visible.length === 0 && <p className="ui-muted" role="status">{continuation ? t.noneLoaded : t.empty}</p>}
        {visible.length > 0 && <ul className="divide-y divide-[var(--line)]">
          {visible.map((row, index) => <li key={row.event + ":" + row.occurred_at + ":" + index} className="py-3">
            <details>
              <summary className="cursor-pointer rounded focus-visible:outline-2">
                <span className="font-medium">{auditEventLabel(row.event, locale) ?? t.unknown}</span>
                {' · '}<time className="ui-muted text-sm" dateTime={row.occurred_at}>{timestamp.format(new Date(row.occurred_at))}</time>
              </summary>
              <dl className="mt-2 grid gap-1 ps-4 text-sm">
                <div><dt className="inline font-medium">{t.actor}: </dt><dd className="inline">{'actor_id' in row ? row.actor_id ?? t.system : t.system}</dd></div>
                {'subject_user_id' in row && row.subject_user_id !== null && <div><dt className="inline font-medium">{t.subject}: </dt><dd className="inline">{row.subject_user_id}</dd></div>}
                {'role_id' in row && <div><dt className="inline font-medium">{t.role}: </dt><dd className="inline">{row.role_id}</dd></div>}
                {'before' in row && <div><dt className="inline font-medium">{t.change}: </dt><dd className="inline">{auditFieldLabel(row.field, locale) ?? t.change}: {displayValue(row.before)} → {displayValue(row.after)}</dd></div>}
                {teamId === undefined && (row.event === 'user_status_changed' || row.event === 'user_sign_in_factor_disabled') && row.reason && row.reason_detail
                  && Object.hasOwn(reasonCopy.reasons, row.reason) && <>
                    <div><dt className="inline font-medium">{reasonCopy.reasonCategory}: </dt><dd className="inline">{reasonCopy.reasons[row.reason]}</dd></div>
                    <div><dt className="font-medium">{reasonCopy.reasonDetail}</dt><dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.reason_detail}</dd></div>
                  </>}
                {teamId === undefined && row.event === 'user_sessions_ended' && <>
                  <div><dt className="inline font-medium">{t.sessionsEnded}: </dt><dd className="inline">{row.sessions_ended}</dd></div>
                  {row.reason && <div><dt className="font-medium">{reasonCopy.reasonDetail}</dt><dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.reason}</dd></div>}
                </>}
                {teamId === undefined && row.event === 'user_sign_in_factor_disabled' && <>
                  <div><dt className="inline font-medium">{t.signInMethod}: </dt><dd className="inline">{row.factor === 'passkeys' ? t.passkeys : t.totp}</dd></div>
                  <div><dt className="inline font-medium">{t.sessionsEnded}: </dt><dd className="inline">{row.sessions_revoked}</dd></div>
                </>}
                {'assigned' in row && <div>{row.assigned ? t.assigned : t.unassigned}</div>}
                {'access_request_id' in row && <div><dt className="inline font-medium">{t.request}: </dt><dd className="inline">{row.access_request_id}</dd></div>}
              </dl>
            </details>
          </li>)}
        </ul>}
        {moreError && <Alert variant="warning"><AlertDescription>{moreError === 'restart' ? t.cursorExpired : t.loadMoreFailed}</AlertDescription></Alert>}
        {continuation && (moreError === 'restart'
          ? <Button variant="secondary" className="justify-self-start" onClick={reload}>{t.restart}</Button>
          : <Button variant="secondary" className="justify-self-start" disabled={loadingMore}
              onClick={() => loadMore(continuation)}>{loadingMore ? t.loading : t.loadMore}</Button>)}
      </>}
    </section>
  </>;
}
