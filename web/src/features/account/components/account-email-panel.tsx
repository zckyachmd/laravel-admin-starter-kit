import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MailIcon } from 'lucide-react';
import { PasswordInput } from '@/components/password-input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { AccountPendingRows } from './account-page-skeleton';
import { Button } from '@/components/ui/button';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { accountEmailCopy } from '@/locales/account-email';
import { accountEmailLink, clearAccountEmailLink, readAccountEmail, writeAccountEmail } from '../api/account-email';

export function AccountEmailPanel({ locale, accountId, onVerified, onStatus }: {
  locale: Locale; accountId: number; onVerified?: () => void; onStatus?: (verifiedEmail: string | undefined) => void;
}) {
  const copy = accountEmailCopy[locale];
  const [identity, setIdentity] = useState<Awaited<ReturnType<typeof readAccountEmail>>>();
  const [link, setLink] = useState(accountEmailLink);
  const [notice, setNotice] = useState<'sent' | 'done' | 'failure' | 'invalid' | 'unavailable' | 'limited'>();
  const [editor, setEditor] = useState<'change' | 'resend'>();
  const [fieldError, setFieldError] = useState<'email' | 'password'>();
  const [editorError, setEditorError] = useState<'failure' | 'unavailable' | 'limited'>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const writing = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void readAccountEmail(controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        setIdentity(data);
        onStatus?.(data.status === 'verified' ? data.email : undefined);
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setLoadFailed(true);
        onStatus?.(undefined);
      }
    });
    return () => controller.abort();
  }, [accountId, attempt, onStatus]);

  useEffect(() => () => { writing.current?.abort(); }, []);

  async function submit(action: 'request' | 'resend' | 'confirm', body: Record<string, string> = {}) {
    if (writing.current || !identity?.can_deliver) return;
    const controller = new AbortController();
    writing.current = controller;
    setBusy(true);
    setNotice(undefined);
    setFieldError(undefined);
    setEditorError(undefined);
    try {
      await writeAccountEmail(action, accountId, body, controller.signal);
      if (controller.signal.aborted) return;
      if (action === 'confirm') {
        clearAccountEmailLink();
        setLink({ opened: false, token: undefined });
        onVerified?.();
      }
      setEditor(undefined);
      setNotice(action === 'confirm' ? 'done' : 'sent');
      setAttempt((n) => n + 1);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action === 'confirm' && error instanceof ApiHttpError && [401, 403, 409, 422].includes(error.status)) {
        clearAccountEmailLink();
        setLink({ opened: false, token: undefined });
        setNotice('invalid');
      } else if (action === 'request' && error instanceof ApiHttpError && [409, 422].includes(error.status)) {
        setFieldError(error.status === 409 ? 'email' : 'password');
      } else {
        const reason = error instanceof ApiHttpError && error.status === 503 ? 'unavailable'
          : error instanceof ApiHttpError && error.status === 429 ? 'limited' : 'failure';
        if (action === 'confirm') setNotice(reason);
        else setEditorError(reason);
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

  return <section className="account-email" aria-label={copy.label} aria-busy={busy}>
    {!identity ? (loadFailed
      ? <div><Alert variant="destructive"><AlertDescription>{copy.failure}</AlertDescription></Alert>
        <Button variant="secondary" onClick={() => { setLoadFailed(false); setAttempt((n) => n + 1); }}>{copy.retry}</Button></div>
      : <div><span role="status" className="sr-only">{copy.loading}</span><AccountPendingRows count={1} actions={false} /></div>) : <>
      <Dialog open={editor !== undefined} onOpenChange={(open) => {
        if (!open && !busy) { setEditor(undefined); setFieldError(undefined); setEditorError(undefined); }
      }}>
        <div className="account-row account-email-row">
          <span className="account-row-icon"><MailIcon aria-hidden="true" /></span>
          <span className="account-row-copy">
            <strong>{copy.label}</strong>
            <small className="account-email-address">{identity.email}</small>
            {identity.status !== 'verified' && <small className="account-email-status">
              {identity.pending_expired ? copy.expired : copy[identity.status]}
            </small>}
          </span>
          {identity.can_deliver && <div className="account-actions account-email-actions">
            <DialogTrigger asChild>
              <Button variant="secondary" disabled={busy} onClick={() => setEditor('change')}>{copy.change}</Button>
            </DialogTrigger>
            {identity.status !== 'verified' && <Button variant="secondary" disabled={busy} onClick={() => setEditor('resend')}>
              {identity.status === 'pending' ? copy.resend : copy.verify}
            </Button>}
          </div>}
        </div>
        {identity.pending_email && <Alert>
          <AlertDescription>
            <span className="block break-all">{copy.pendingAddress} <strong>{identity.pending_email}</strong></span>
            <span>{copy.help}</span>
          </AlertDescription>
        </Alert>}
          <DialogContent placement="responsive" className="account-email-dialog">
          <DialogHeader title={editor === 'change' ? copy.change : identity.pending_email ? copy.pending : copy.verify} closeLabel={copy.cancel} />
          <div className="account-dialog-body">
            <DialogDescription className="ui-muted">
              {editor === 'change' || identity.pending_email ? copy.help : copy.verifyHelp}
            </DialogDescription>
            {editorError && <Alert variant="destructive"><AlertDescription>{copy[editorError]}</AlertDescription></Alert>}
            {editor === 'change' ? <form className="ui-form" method="post" onSubmit={request}>
              <label className="ui-field">{copy.newEmail}
                <input className="ui-input" type="email" name="email" autoComplete="email" maxLength={254} required disabled={busy}
                  aria-invalid={fieldError === 'email' || undefined}
                  aria-describedby={fieldError === 'email' ? 'account-new-email-error' : undefined}
                  onInput={() => { if (fieldError === 'email') setFieldError(undefined); }} />
                {fieldError === 'email' && <span id="account-new-email-error" role="alert">{copy.addressError}</span>}
              </label>
              <label className="ui-field">{copy.password}
                <PasswordInput locale={locale} name="current_password" autoComplete="current-password" disabled={busy} required
                  aria-invalid={fieldError === 'password' || undefined}
                  aria-describedby={fieldError === 'password' ? 'account-email-password-error' : undefined}
                  onInput={() => { if (fieldError === 'password') setFieldError(undefined); }} />
                {fieldError === 'password' && <span id="account-email-password-error" role="alert">{copy.passwordError}</span>}
              </label>
              <p className="account-dialog-note"><MailIcon aria-hidden="true" />{copy.newEmailNotice}</p>
              <div className="account-dialog-footer">
                <DialogClose asChild><Button type="button" variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                <Button type="submit" disabled={busy}>{busy ? copy.sending : copy.request}</Button>
              </div>
            </form> : <>
              <p className="break-all">{identity.pending_email ?? identity.email}</p>
              <div className="flex flex-wrap justify-end gap-2">
                <DialogClose asChild><Button type="button" variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                <Button disabled={busy} onClick={() => void submit('resend')}>{busy ? copy.sending : identity.pending_email ? copy.resend : copy.request}</Button>
              </div>
            </>}
          </div>
        </DialogContent>
      </Dialog>
      {link.opened && (link.token ? <Alert>
        <AlertDescription className="space-y-2">
          <p>{copy.proof}</p>
          <Button disabled={busy || !identity.can_deliver} onClick={() => void submit('confirm', { token: link.token ?? '' })}>{busy ? copy.loading : copy.confirm}</Button>
        </AlertDescription>
      </Alert> : <Alert variant="destructive"><AlertDescription>{copy.invalid}</AlertDescription></Alert>)}
    </>}
    {notice && <Alert variant={notice === 'sent' || notice === 'done' ? 'success' : 'destructive'}>
      <AlertDescription>{copy[notice]}</AlertDescription></Alert>}
  </section>;
}
