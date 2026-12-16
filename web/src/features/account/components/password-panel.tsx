import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/password-input';
import { accountPasswordCopy as securityCopy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useId, useState, type FormEvent } from 'react';
import { authError } from '../../auth';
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
    <section className="ui-panel" aria-labelledby={securityTitleId}>
      <h2 id={securityTitleId}>{security.heading}</h2>
      <p id={securityHintId}>{security.warning}</p>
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
        <Button type="submit" disabled={controlsDisabled}>
          {changing ? security.submitting : security.submit}
        </Button>
      </form>
      {rotationError && <p className="ui-error" role="alert">{
        rotationError === 'csrf' || rotationError === 'forbidden' || rotationError === 'limited'
          ? authCopy[locale][rotationError]
          : security[rotationError]
      }</p>}
    </section>
  );
}
