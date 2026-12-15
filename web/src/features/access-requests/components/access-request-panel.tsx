import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { accessRequestCopy, accessRequestDate } from '@/locales/access-requests';
import { readOwnAccessRequest, submitOwnAccessRequest, type OwnAccessRequest } from '../api/access-requests-api';

type State =
  | { status: 'loading' | 'hidden' }
  | { status: 'error'; message: 'loadFailed' | 'submitFailed' }
  | { status: 'ready'; request: OwnAccessRequest | null };

export function AccessRequestPanel({ locale, disabled, recheckAccess }: {
  locale: Locale; disabled: boolean; recheckAccess: () => void;
}) {
  const t = accessRequestCopy[locale];
  const id = useId();
  const request = useRef<AbortController>(null);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [retry, setRetry] = useState(0);
  const retryAction = useRef(recheckAccess);
  useEffect(() => { retryAction.current = recheckAccess; }, [recheckAccess]);

  useEffect(() => {
    const controller = new AbortController();
    readOwnAccessRequest(controller.signal).then((record) => {
      if (!controller.signal.aborted) setState({ status: 'ready', request: record });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiHttpError && [401, 403, 404].includes(error.status)) {
        setState({ status: 'hidden' });
        if (retry > 0 && error.status !== 404) retryAction.current();
      } else setState({ status: 'error', message: 'loadFailed' });
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => () => request.current?.abort(), []);

  function refresh() {
    if (disabled || request.current || state.status === 'loading') return;
    setState({ status: 'loading' });
    setRetry((value) => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = reason.trim();
    if (disabled || request.current || !value || value.length > 500
      || state.status !== 'ready' || state.request?.status === 'pending') return;

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const record = await submitOwnAccessRequest(value, controller.signal);
      if (controller.signal.aborted) return;
      setReason('');
      setState({ status: 'ready', request: record });
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (status === 409) {
        setReason('');
        setState({ status: 'loading' });
        setRetry((current) => current + 1);
      } else if (status === 401 || status === 403 || status === 404) {
        setState({ status: 'hidden' });
        if (status !== 404) retryAction.current();
      } else {
        setState({ status: 'error', message: 'submitFailed' });
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  if (state.status === 'hidden' || state.status === 'loading') return null;
  return (
    <section className="mt-5 grid gap-3" aria-labelledby={id} aria-busy={busy}>
      <h2 id={id} className="font-semibold">{t.title}</h2>
      {state.status === 'error' && <Alert variant="destructive"><AlertDescription>{t[state.message]}</AlertDescription></Alert>}
      {state.status === 'ready' && state.request && (
        <Alert role="status">
          <AlertTitle>{t[state.request.status]}</AlertTitle>
          <AlertDescription>
            <p>{t.requestedAt}: <time dateTime={state.request.requested_at}>{accessRequestDate(locale, state.request.requested_at)}</time></p>
            {state.request.resolved_at && (
              <p>{t.resolvedAt}: <time dateTime={state.request.resolved_at}>{accessRequestDate(locale, state.request.resolved_at)}</time></p>
            )}
            {state.request.status === 'resolved' && <p>{t.canReapply}</p>}
          </AlertDescription>
        </Alert>
      )}
      {state.status === 'ready' && state.request?.status !== 'pending' && (
        <form method="post" className="grid gap-3" onSubmit={(event) => void submit(event)}>
          <p id={id + '-notes'}>{t.explanation}</p>
          <Field>
            <FieldLabel htmlFor={id + '-reason'}>{t.reason}</FieldLabel>
            <textarea id={id + '-reason'} className="portal-input" rows={3} maxLength={500} required disabled={disabled || busy}
              value={reason} onChange={(event) => setReason(event.target.value)} aria-describedby={id + '-reason-help'} />
            <p className="text-xs font-normal" id={id + '-reason-help'}>{t.reasonHelp}</p>
          </Field>
          <Button type="submit" disabled={disabled || busy || !reason.trim()} className="w-full">{busy ? t.sending : t.send}</Button>
        </form>
      )}
      <Button type="button" variant="secondary" disabled={disabled || busy} onClick={refresh}>{t.refresh}</Button>
    </section>
  );
}
