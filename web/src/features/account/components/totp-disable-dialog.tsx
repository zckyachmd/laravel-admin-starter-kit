import { useId, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { authError } from '@/features/auth/api/auth-api';
import { ApiHttpError } from '@/lib/api/errors';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { disableTotp } from '../api/totp-enrollment-api';
import { totpCopy } from './totp-copy';
import { TotpAlert, TotpDialog } from './totp-shared';

export function TotpDisableDialog({ locale, disabled, running, run, onDisabled, expireSession }: {
  locale: Locale; disabled: boolean; running: boolean; run: (action: () => Promise<void>) => Promise<void>;
  onDisabled: () => void; expireSession: () => void;
}) {
  const copy = totpCopy[locale];
  const passwordId = useId();
  const request = useRef(false);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<'password' | 'other'>();
  const [message, setMessage] = useState('');

  function toggle(next: boolean) {
    if (request.current || running) return;
    setOpen(next);
    setFailure(undefined);
    setMessage('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || request.current) return;
    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') ?? '');
    if (!password) return;
    setFailure(undefined);
    form.reset();
    void run(async () => {
      request.current = true;
      try {
        await disableTotp(password);
        setOpen(false);
        onDisabled();
        toast.success(copy.disableSuccess, { id: 'authenticator-disabled' });
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 401) {
          setOpen(false);
          expireSession();
          return;
        }
        const reason = authError(error, 'saveFailed');
        setFailure(reason === 'invalid' ? 'password' : 'other');
        setMessage(reason === 'invalid' ? copy.invalidPassword : reason === 'saveFailed' ? copy.failed : authCopy[locale][reason]);
      } finally {
        request.current = false;
      }
    });
  }

  return <TotpDialog open={open} setOpen={toggle} trigger={copy.disable} disabled={disabled}
    title={copy.disable} description={copy.disableDescription} locale={locale} busy={running}>
    <form method="post" onSubmit={submit} aria-busy={running}>
      <div className="totp-dialog-body">
        <TotpAlert title={copy.disableWarning} warning>{copy.disableWarningHelp}</TotpAlert>
        <Field>
          <FieldLabel htmlFor={passwordId}>{copy.password}</FieldLabel>
          <PasswordInput id={passwordId} name="password" locale={locale} autoComplete="current-password" required
            disabled={disabled} aria-invalid={failure === 'password' || undefined} aria-describedby={failure === 'password' ? passwordId + '-error' : undefined} />
          {failure === 'password' && <FieldError id={passwordId + '-error'}>{message}</FieldError>}
        </Field>
        {failure && failure !== 'password' && <TotpAlert title={copy.error}>{message}</TotpAlert>}
      </div>
      <footer className="totp-dialog-actions">
        <Button variant="secondary" disabled={running} onClick={() => toggle(false)}>{copy.cancel}</Button>
        <Button className="account-destructive-primary" type="submit" disabled={disabled}>{copy.disable}</Button>
      </footer>
    </form>
  </TotpDialog>;
}
