import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PasswordInput } from '@/components/password-input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { accountEmailCopy } from '@/locales/account-email';
import { accountEmailLink, clearAccountEmailLink, readAccountEmail, writeAccountEmail } from '../api/account-email';

export function AccountEmailPanel({ locale, accountId, onVerified }: {
  locale: Locale; accountId: number; onVerified?: () => void;
}) {
  const copy = accountEmailCopy[locale];
  const [identity, setIdentity] = useState<Awaited<ReturnType<typeof readAccountEmail>>>();
  const [link, setLink] = useState(accountEmailLink);
  const [notice, setNotice] = useState<'sent' | 'done' | 'failure' | 'invalid' | 'unavailable'>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const writing = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void readAccountEmail(controller.signal).then((data) => {
      if (!controller.signal.aborted) setIdentity(data);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => controller.abort();
  }, [accountId, attempt]);

  useEffect(() => () => { writing.current?.abort(); }, []);

  async function submit(action: 'request' | 'resend' | 'confirm', body: Record<string, string> = {}) {
    if (writing.current || !identity?.can_deliver) return;
    const controller = new AbortController();
    writing.current = controller;
    setBusy(true);
    setNotice(undefined);
    try {
      await writeAccountEmail(action, accountId, body, controller.signal);
      if (controller.signal.aborted) return;
      if (action === 'confirm') {
        clearAccountEmailLink();
        setLink({ opened: false, token: undefined });
        onVerified?.();
      }
      setNotice(action === 'confirm' ? 'done' : 'sent');
      setAttempt((n) => n + 1);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action === 'confirm' && error instanceof ApiHttpError && [401, 403, 409, 422].includes(error.status)) {
        clearAccountEmailLink();
        setLink({ opened: false, token: undefined });
        setNotice('invalid');
      } else {
        setNotice(error instanceof ApiHttpError && error.status === 503 ? 'unavailable' : 'failure');
      }
    } finally {
      writing.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('current_password') ?? '');
    const passwordField = form.elements.namedItem('current_password');
    if (passwordField instanceof HTMLInputElement) passwordField.value = '';
    void submit('request', { email: String(fields.get('email') ?? ''), current_password: password });
  }

  return <section className="space-y-3" aria-label={copy.label} aria-busy={busy}>
    {!identity ? (loadFailed
      ? <div><Alert variant="destructive"><AlertDescription>{copy.failure}</AlertDescription></Alert>
        <Button variant="secondary" onClick={() => { setLoadFailed(false); setAttempt((n) => n + 1); }}>{copy.retry}</Button></div>
      : <p role="status">{copy.loading}</p>) : <>
      <div><strong>{copy.label}</strong><p className="break-all">{identity.email}</p><p className="ui-muted">{identity.pending_expired ? copy.expired : copy[identity.status]}</p></div>
      <p className="ui-muted">{copy.help}</p>
      {identity.pending_email && <p className="break-all">{copy.pendingAddress} <strong>{identity.pending_email}</strong></p>}
      {!identity.can_deliver && <p className="ui-muted">{copy.unavailable}</p>}
      {link.opened && (link.token ? <div className="space-y-2">
        <p>{copy.proof}</p>
        <Button disabled={busy || !identity.can_deliver} onClick={() => void submit('confirm', { token: link.token ?? '' })}>{copy.confirm}</Button>
      </div> : <Alert variant="destructive"><AlertDescription>{copy.invalid}</AlertDescription></Alert>)}
      {identity.status !== 'verified' && <Button variant="secondary" disabled={busy || !identity.can_deliver}
        onClick={() => void submit('resend')}>{identity.status === 'pending' ? copy.resend : copy.verify}</Button>}
      <form className="ui-form" method="post" onSubmit={request}>
        <label className="ui-field">{copy.newEmail}<input type="email" name="email" autoComplete="email" maxLength={254} required
          disabled={busy || !identity.can_deliver} /></label>
        <label className="ui-field">{copy.password}<PasswordInput locale={locale} name="current_password"
          autoComplete="current-password" disabled={busy || !identity.can_deliver} required /></label>
        <Button type="submit" disabled={busy || !identity.can_deliver}>{copy.request}</Button>
      </form>
    </>}
    {notice && <Alert variant={notice === 'sent' || notice === 'done' ? 'success' : 'destructive'}>
      <AlertDescription>{copy[notice]}</AlertDescription></Alert>}
  </section>;
}
