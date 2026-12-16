import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { MailIcon } from 'lucide-react';
import { toast } from 'sonner';
import { PasswordInput } from '@/components/password-input';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { accountEmailCopy } from '@/locales/account-email';
import { AccountEmailValidationError, hasAccountEmailLink, takeAccountEmailLink, readAccountEmail, writeAccountEmail } from '../api/account-email';

export function AccountEmailPanel({ locale, accountId, sessionEmail, onVerified, onStatus }: {
  locale: Locale; accountId: number; sessionEmail: string; onVerified?: () => void; onStatus?: (verifiedEmail: string | undefined) => void;
}) {
  const copy = accountEmailCopy[locale];
  const [identity, setIdentity] = useState<Awaited<ReturnType<typeof readAccountEmail>>>();
  const [verifying, setVerifying] = useState(hasAccountEmailLink);
  const [notice, setNotice] = useState<'failure' | 'invalid' | 'unavailable' | 'limited'>();
  const [editor, setEditor] = useState<'change' | 'resend'>();
  const [fieldErrors, setFieldErrors] = useState<Array<'email' | 'unchanged-email' | 'current_password'>>([]);
  const emailId = useId();
  const passwordId = useId();
  const requestForm = useRef<HTMLFormElement>(null);
  const [editorError, setEditorError] = useState<'failure' | 'unavailable' | 'limited'>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const isChangingAddress = identity?.pending_email != null && identity.pending_email.toLowerCase() !== identity.email.toLowerCase();
  const writing = useRef<AbortController | null>(null);
  const invalidAddress = fieldErrors.includes('email') || fieldErrors.includes('unchanged-email');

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
    setFieldErrors([]);
    setEditorError(undefined);
    try {
      await writeAccountEmail(action, accountId, body, controller.signal);
      if (controller.signal.aborted) return;
      if (action === 'confirm') {
        onVerified?.();
      } else {
        toast.success(copy.requested, { id: 'account-email-verification-request' });
      }
      setEditor(undefined);
      setAttempt((n) => n + 1);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action === 'confirm' && error instanceof ApiHttpError && [401, 403, 409, 422].includes(error.status)) {
        setNotice('invalid');
      } else if (action === 'request' && error instanceof AccountEmailValidationError && error.fields.length) {
        showRequestFieldErrors(error.fields);
      } else if (action === 'request' && error instanceof ApiHttpError && error.status === 409) {
        showRequestFieldErrors(['email']);
      } else {
        const reason = error instanceof ApiHttpError && error.status === 503 ? 'unavailable'
          : error instanceof ApiHttpError && error.status === 429 ? 'limited' : 'failure';
        if (action === 'confirm') setNotice(reason === 'failure' ? 'unavailable' : reason);
        else setEditorError(reason);
      }
    } finally {
      writing.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const confirmLink = useEffectEvent(() => {
    const link = takeAccountEmailLink();
    if (!link.opened) { setVerifying(false); return; }
    if (!link.token || !identity?.can_deliver) {
      setNotice(link.token ? 'unavailable' : 'invalid');
      setVerifying(false);
      return;
    }
    void submit('confirm', { token: link.token }).finally(() => setVerifying(false));
  });

  useEffect(() => {
    if (!identity || !verifying) return;
    // StrictMode may replay mount effects. Claim the in-memory link only after
    // the profile is mounted, and never reuse its token after an attempt.
    const timer = window.setTimeout(() => confirmLink(), 0);
    return () => window.clearTimeout(timer);
  }, [identity, verifying]);

  function showRequestFieldErrors(fields: Array<'email' | 'current_password'>) {
    setFieldErrors(fields);
    requestAnimationFrame(() => {
      const field = requestForm.current?.elements.namedItem(fields[0] ?? '');
      if (field instanceof HTMLInputElement) field.focus();
    });
  }

  function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get('email') ?? '').trim();
    if (email.toLowerCase() === (identity?.email ?? sessionEmail).trim().toLowerCase()) {
      setEditorError(undefined);
      setFieldErrors(['unchanged-email']);
      const emailField = form.elements.namedItem('email');
      if (emailField instanceof HTMLInputElement) emailField.focus();
      return;
    }
    const password = String(fields.get('current_password') ?? '');
    const passwordField = form.elements.namedItem('current_password');
    if (passwordField instanceof HTMLInputElement) passwordField.value = '';
    void submit('request', { email, current_password: password });
  }

  return <section className="account-email" aria-label={copy.label} aria-busy={busy || verifying}>
    <Dialog open={editor !== undefined} onOpenChange={(open) => {
      if (!open && !busy) { setEditor(undefined); setFieldErrors([]); setEditorError(undefined); }
    }}>
      <div className="account-row account-email-row">
        <span className="account-row-icon"><MailIcon aria-hidden="true" /></span>
        <span className="account-row-copy">
          <strong>{copy.label}</strong>
          <small className="account-email-address">{identity?.email ?? sessionEmail}</small>
        </span>
        {identity && <div className="account-actions account-email-actions">
          <DialogTrigger asChild>
            <Button variant="secondary" disabled={busy} onClick={() => setEditor('change')}>{copy.change}</Button>
          </DialogTrigger>
          {identity.can_deliver && identity.status !== 'verified' && <Button variant="secondary" disabled={busy} onClick={() => setEditor('resend')}>
            {identity.status === 'pending' ? copy.resend : copy.verify}
          </Button>}
        </div>}
      </div>
      {!identity ? (loadFailed
        ? <div><Alert variant="destructive"><AlertDescription>{copy.failure}</AlertDescription></Alert>
          <Button variant="secondary" onClick={() => { setLoadFailed(false); setAttempt((n) => n + 1); }}>{copy.retry}</Button></div>
        : <span role="status" className="sr-only">{copy.loading}</span>) : <>
        <DialogContent placement="responsive" className="account-email-dialog">
          <DialogHeader title={editor === 'change' ? copy.change : isChangingAddress ? copy.pending : copy.verify} closeLabel={copy.cancel} />
          <div className="account-dialog-body">
            <DialogDescription className="ui-muted">
              {!identity.can_deliver ? copy.unavailable : editor === 'change' ? copy.newEmailNotice : isChangingAddress ? copy.help : copy.verifyHelp}
            </DialogDescription>
            {editorError && <Alert variant="destructive"><AlertDescription>{copy[editorError]}</AlertDescription></Alert>}
            {!identity.can_deliver ? <div className="account-dialog-footer">
              <DialogClose asChild><Button type="button" variant="secondary">{copy.close}</Button></DialogClose>
            </div> : editor === 'change' ? <form ref={requestForm} className="ui-form" method="post" onSubmit={request}>
              <Field>
                <FieldLabel htmlFor={emailId}>{copy.newEmail}</FieldLabel>
                <input id={emailId} className="ui-input" type="email" name="email" autoComplete="email" maxLength={254} required disabled={busy}
                  aria-invalid={invalidAddress || undefined} aria-describedby={invalidAddress ? emailId + '-error' : undefined}
                  onInput={() => setFieldErrors((fields) => fields.filter((field) => field === 'current_password'))} />
                {invalidAddress && <FieldError id={emailId + '-error'}>{fieldErrors.includes('unchanged-email') ? copy.sameAddressError : copy.addressError}</FieldError>}
              </Field>
              <Field>
                <FieldLabel htmlFor={passwordId}>{copy.password}</FieldLabel>
                <PasswordInput id={passwordId} locale={locale} name="current_password" autoComplete="current-password" disabled={busy} required
                  aria-invalid={fieldErrors.includes('current_password') || undefined}
                  aria-describedby={fieldErrors.includes('current_password') ? passwordId + '-error' : undefined}
                  onInput={() => setFieldErrors((fields) => fields.filter((field) => field !== 'current_password'))} />
                {fieldErrors.includes('current_password') && <FieldError id={passwordId + '-error'}>{copy.passwordError}</FieldError>}
              </Field>
              <div className="account-dialog-footer">
                <DialogClose asChild><Button type="button" variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                <Button type="submit" disabled={busy}>{busy ? copy.sending : copy.request}</Button>
              </div>
            </form> : <>
              <p className="break-all">{identity.pending_email ?? identity.email}</p>
              <div className="flex flex-wrap justify-end gap-2">
                <DialogClose asChild><Button type="button" variant="secondary" disabled={busy}>{copy.cancel}</Button></DialogClose>
                <Button disabled={busy} onClick={() => void submit('resend')}>{busy ? copy.sending : identity.status === 'pending' ? copy.resend : copy.request}</Button>
              </div>
            </>}
          </div>
        </DialogContent>

      </>}
    </Dialog>
    {identity && verifying && <p role="status">{copy.verifying}</p>}
    {notice && <Alert variant="destructive">
      <AlertDescription>{copy[notice]}</AlertDescription></Alert>}
  </section>;
}
