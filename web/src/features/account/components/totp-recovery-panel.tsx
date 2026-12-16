import { KeyRoundIcon } from 'lucide-react';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { totpRecoveryCopy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { authError } from '../../auth';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { rotateTotpRecoveryCodes } from '../api/totp-recovery-api';
import { BackupCodeActions, TotpAlert, TotpDialog } from './totp-shared';
import { totpCopy } from './totp-copy';

export function TotpRecoveryPanel({ locale, disabled, running, run, expireSession }: {
  locale: Locale; disabled: boolean; running: boolean; run: (save: () => Promise<void>) => Promise<void>;
  expireSession: () => void;
}) {
  const t = totpRecoveryCopy[locale];
  const copy = totpCopy[locale];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[]>();
  const [error, setError] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clear = () => {
      request.current?.abort();
      setCodes(undefined);
      setError(undefined);
      setOpen(false);
    };
    window.addEventListener('pagehide', clear);
    return () => {
      window.removeEventListener('pagehide', clear);
      request.current?.abort();
    };
  }, []);

  useEffect(() => { if (codes) results.current?.focus(); }, [codes]);

  function close(next: boolean) {
    if (request.current || running) return;
    setOpen(next);
    if (!next) { setCodes(undefined); setError(undefined); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || request.current) return;
    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') ?? '');
    form.reset();
    setError(undefined);
    void run(async () => {
      const controller = new AbortController();
      request.current = controller;
      try {
        const next = await rotateTotpRecoveryCodes(password, controller.signal);
        if (!controller.signal.aborted) setCodes(next);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiHttpError && failure.status === 401) {
          setOpen(false);
          expireSession();
        } else {
          const reason = authError(failure, 'checkFailed');
          setError(reason === 'invalid' ? copy.invalidPassword : reason === 'checkFailed' ? copy.failed : authCopy[locale][reason]);
        }
      } finally {
        if (request.current === controller) request.current = null;
      }
    });
  }

  return <section className="account-row account-authenticator-row" aria-labelledby={id}>
    <span className="account-row-icon"><KeyRoundIcon aria-hidden="true" /></span>
    <div className="account-row-copy">
      <h3 id={id} className="font-semibold">{t.title}</h3>
      <small>{t.description}</small>
    </div>
    <TotpDialog open={open} setOpen={close} trigger={copy.rotateTitle} disabled={disabled}
      title={codes ? copy.rotatedTitle : copy.rotateTitle} description={codes ? copy.rotatedHelp : copy.rotateHelp} locale={locale} busy={running}>
      {codes ? <div className="totp-dialog-form" tabIndex={-1} ref={results}>
        <div className="totp-dialog-body">
          <TotpAlert title={copy.oldInvalid} success>{copy.oldInvalidHelp}</TotpAlert>
          <BackupCodeActions codes={codes} locale={locale} disabled={disabled} />
        </div>
        <footer className="totp-dialog-actions"><Button onClick={() => close(false)}>{copy.done}</Button></footer>
      </div> : <form method="post" onSubmit={submit} aria-busy={running}>
        <div className="totp-dialog-body">
          <TotpAlert title={copy.rotationWarning} warning>{copy.rotationWarningHelp}</TotpAlert>
          <Field>
            <FieldLabel htmlFor={id + '-password'}>{copy.password}</FieldLabel>
            <PasswordInput id={id + '-password'} name="password" locale={locale} autoComplete="current-password" required disabled={disabled} />
          </Field>
          {error && <TotpAlert title={copy.error}>{error}</TotpAlert>}
        </div>
        <footer className="totp-dialog-actions">
          <Button variant="secondary" onClick={() => close(false)} disabled={disabled}>{copy.cancel}</Button>
          <Button type="submit" disabled={disabled}>{copy.rotate}</Button>
        </footer>
      </form>}
    </TotpDialog>
  </section>;
}
