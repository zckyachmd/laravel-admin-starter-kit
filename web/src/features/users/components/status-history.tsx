import { CircleAlertIcon } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiHttpError } from '@/lib/api/errors';
import { useDisplayTimeZone } from '@/lib/display-time-zone';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { directoryUi, statusHistoryCopy } from '@/locales/users';
import { listStatusHistory, statusReasons, type StatusHistoryPage } from '../api/users-api';

export { statusHistoryLabel } from '@/locales/users';

export function StatusHistory({ id, user, locale, expireSession }: {
  id: string; user: { id: number; name: string }; locale: Locale; expireSession: () => void;
}) {
  const copy = statusHistoryCopy[locale];
  const ui = directoryUi[locale];
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<StatusHistoryPage | 'failed' | 'forbidden' | 'missing'>();
  const expire = useEffectEvent(expireSession);
  const userId = user.id;

  useLayoutEffect(() => {
    const controller = new AbortController();
    listStatusHistory(userId, page, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 401) expire();
      else setResult(status === 403 ? 'forbidden' : status === 404 ? 'missing' : 'failed');
    });
    return () => controller.abort();
  }, [userId, page, attempt]);

  function load(next: number) {
    setResult(undefined);
    setPage(next);
    if (next === page) setAttempt((value) => value + 1);
  }

  const date = new Intl.DateTimeFormat(locale, {
    timeZone: useDisplayTimeZone(), year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
  const number = new Intl.NumberFormat(locale);
  const meta = typeof result === 'object' ? result.meta : undefined;
  const unavailable = locale === 'id' ? 'Tidak tercatat' : 'Not recorded';
  return <section id={id} className="users-history" aria-busy={result === undefined}>
    <p className={result === undefined || Boolean(meta?.total) ? 'sr-only' : 'ui-muted'} role="status">
      {result === undefined ? copy.loading : meta ? meta.total === 0 ? copy.empty : copy.page(number.format(meta.current_page), number.format(meta.last_page)) : ''}
    </p>
    {result === undefined && <div className="users-history-skeleton"><Skeleton /><Skeleton /></div>}
    {typeof result === 'string' && <>
      <Alert variant="destructive"><CircleAlertIcon aria-hidden="true" /><AlertDescription>{result === 'forbidden' ? authCopy[locale].forbidden : copy[result]}</AlertDescription></Alert>
      {result === 'failed' && <Button variant="secondary" onClick={() => load(page)}>{copy.retry}</Button>}
    </>}
    {typeof result === 'object' && result.data.length > 0 && <ol className="users-history-list">
      {result.data.map((entry) => {
        const reason = statusReasons.find((reason) => reason === entry.reason);
        return <li key={entry.id}>
          <p><strong>{entry.old_is_disabled ? copy.inactive : copy.active} → {entry.new_is_disabled ? copy.inactive : copy.active}</strong></p>
          <p className="ui-muted"><time dateTime={entry.occurred_at}>{date.format(new Date(entry.occurred_at))}</time> · {entry.actor_name ?? copy.unknownActor}</p>
          <dl className="users-details">
            <div><dt>{ui.reasonCategory}</dt><dd>{reason ? ui.reasons[reason] : unavailable}</dd></div>
            <div><dt>{ui.reasonDetail}</dt><dd>{entry.reason_detail?.trim() || unavailable}</dd></div>
          </dl>
        </li>;
      })}
    </ol>}
    {meta && (meta.last_page > 1 || meta.current_page > 1) && <nav className="users-dialog-actions" aria-label={copy.pages}>
      <Button variant="secondary" disabled={meta.current_page <= 1} onClick={() => load(Math.min(meta.current_page - 1, meta.last_page))}>{copy.previous}</Button>
      <Button variant="secondary" disabled={meta.current_page >= meta.last_page} onClick={() => load(meta.current_page + 1)}>{copy.next}</Button>
    </nav>}
  </section>;
}
