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
    <section className="portal-panel" aria-labelledby={securityTitleId}>
      <h2 id={securityTitleId}>{security.heading}</h2>
      <p id={securityHintId}>{security.warning} {security.policy}</p>
      <form className="portal-form" method="post" onSubmit={submitPassword}
        onChange={() => setRotationError(undefined)} aria-describedby={securityHintId} aria-busy={changing} noValidate>
        <label className="portal-field">
          <span>{security.current}</span>
          <input className="portal-input" type="password" name="current_password" autoComplete="current-password"
            disabled={controlsDisabled} required />
        </label>
        <label className="portal-field">
          <span>{security.replacement}</span>
          <input className="portal-input" type="password" name="password" autoComplete="new-password"
            disabled={controlsDisabled} required />
        </label>
        <label className="portal-field">
          <span>{security.confirmation}</span>
          <input className="portal-input" type="password" name="password_confirmation" autoComplete="new-password"
            disabled={controlsDisabled} required />
        </label>
        <button className="portal-button" type="submit" disabled={controlsDisabled}>
          {changing ? security.submitting : security.submit}
        </button>
      </form>
      {rotationError && <p className="portal-error" role="alert">{
        rotationError === 'csrf' || rotationError === 'forbidden' || rotationError === 'limited'
          ? authCopy[locale][rotationError]
          : security[rotationError]
      }</p>}
    </section>
  );
}
