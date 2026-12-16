import { LockKeyhole } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/password-input';
import { accountLayoutCopy, accountPasswordCopy as securityCopy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useId, useState, type FormEvent } from 'react';
import { authError } from '@/features/auth/api/auth-api';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { changePassword, passwordError } from '../api/password-api';

export function PasswordPanel({ locale, passwordChanged, expireSession, controlsDisabled, changing, runSave }: {
  passwordChanged: () => void; changing: boolean;
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const security = securityCopy[locale];
  const t = accountLayoutCopy[locale];
  const [open, setOpen] = useState(false);
  const securityTitleId = useId();
  const securityHintId = useId();
  const passwordHintId = useId();
  const [rotationError, setRotationError] = useState<
    ReturnType<typeof passwordError> | ReturnType<typeof authError<'saveFailed'>>
  >();

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = {
      current_password: String(fields.get('current_password') ?? ''),
      password: String(fields.get('password') ?? ''),
      password_confirmation: String(fields.get('password_confirmation') ?? ''),
    };
    const invalid = passwordError(body);
    if (invalid) {
      setRotationError(invalid);
      return;
    }

    void runSave(async () => {
      setRotationError(undefined);
      form.reset();
      try {
        await changePassword(body);
        passwordChanged();
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 401) expireSession();
        else setRotationError(authError(error, 'saveFailed'));
      }
    });
  }

  return (
    <section className="account-row" aria-labelledby={securityTitleId}>
      <span className="account-row-icon"><LockKeyhole aria-hidden="true" /></span>
      <span className="account-row-copy"><strong id={securityTitleId}>{security.heading}</strong><small>{t.passwordSummary}</small></span>
      <Dialog open={open} onOpenChange={(value) => { if (!changing) { setOpen(value); setRotationError(undefined); } }}>
        <DialogTrigger asChild><Button variant="secondary" disabled={controlsDisabled}>{t.passwordAction}</Button></DialogTrigger>
        <DialogContent aria-describedby={securityHintId}>
          <DialogHeader title={t.passwordAction} closeLabel={t.close} />
          <div className="account-dialog-body">
            <DialogDescription id={securityHintId}>{security.warning}</DialogDescription>
              <form className="ui-form" method="post" onSubmit={submitPassword}
                onChange={() => setRotationError(undefined)} aria-describedby={securityHintId} aria-busy={changing} noValidate>
                <div className="ui-field">
                  <label htmlFor="account-current-password">{security.current}</label>
                  <PasswordInput id="account-current-password" locale={locale} name="current_password" autoComplete="current-password"
                    disabled={controlsDisabled} required />
                </div>
                <div className="ui-field">
                  <label htmlFor="account-new-password">{security.replacement}</label>
                  <PasswordInput id="account-new-password" locale={locale} name="password" autoComplete="new-password"
                    aria-describedby={passwordHintId} disabled={controlsDisabled} required />
                  <small id={passwordHintId}>{security.passwordHint}</small>
                </div>
                <div className="ui-field">
                  <label htmlFor="account-password-confirmation">{security.confirmation}</label>
                  <PasswordInput id="account-password-confirmation" locale={locale} name="password_confirmation" autoComplete="new-password"
                    disabled={controlsDisabled} required />
                </div>
                {rotationError && <Alert variant="destructive"><AlertDescription>{
                  rotationError === 'csrf' || rotationError === 'forbidden' || rotationError === 'limited'
                    ? authCopy[locale][rotationError]
                    : security[rotationError]}</AlertDescription></Alert>}
                <div className="account-dialog-footer">
                  <Button variant="secondary" disabled={changing} onClick={() => setOpen(false)}>{t.cancel}</Button>
                  <Button type="submit" disabled={controlsDisabled}>{changing ? security.submitting : security.submit}</Button>
                </div>
              </form>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
