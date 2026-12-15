import { PasswordInput } from '@/components/password-input';
import { totpEnrollmentCopy as copy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { cancelTotpEnrollment, confirmTotpEnrollment, startTotpEnrollment } from '../api/totp-enrollment-api';

export function TotpEnrollmentPanel({ status, locale, controlsDisabled, running, run, onEnrolled, expireSession }: {
  status: 'available' | 'enrolled' | 'unavailable';
  locale: Locale; controlsDisabled: boolean; running: boolean;
  run: (action: () => Promise<void>) => Promise<void>; onEnrolled: () => void; expireSession: () => void;
}) {
  const t = copy[locale];
  const id = useId();
  const [setup, setSetup] = useState<{ secret: string; expiresAt: number }>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!setup) return;
    const timer = setTimeout(() => {
      setSetup(undefined);
      setError(t.expired);
    }, Math.max(0, setup.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [setup, t.expired]);

  function handleFailure(failure: unknown, invalid: string) {
    const status = failure instanceof ApiHttpError ? failure.status : undefined;
    if (status === 401 || status === 403 || status === 404) setSetup(undefined);
    if (status === 401) expireSession();
    else if (status === 409) {
      setSetup(undefined);
      setError(t.expired);
    } else {
      setError(status === 422 ? invalid
        : status === 419 ? authCopy[locale].csrf
        : status === 429 ? authCopy[locale].limited : t.failed);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled || status !== 'available') return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const value = String(fields.get(setup ? 'code' : 'password') ?? '');
    void run(async () => {
      form.reset();
      setError(undefined);
      try {
        if (setup) {
          await confirmTotpEnrollment(value);
          setSetup(undefined);
          onEnrolled();
        } else {
          const { secret, expires_in: seconds } = await startTotpEnrollment(value);
          setSetup({ secret, expiresAt: Date.now() + seconds * 1000 });
        }
      } catch (failure) {
        handleFailure(failure, setup ? t.invalidCode : t.invalidPassword);
      }
    });
  }

  function cancel() {
    if (controlsDisabled) return;
    setSetup(undefined);
    setError(undefined);
    void run(async () => {
      try { await cancelTotpEnrollment(); }
      catch (failure) { handleFailure(failure, t.failed); }
    });
  }

  return <section className="portal-panel" aria-labelledby={id}>
    <h2 id={id}>{t.title}</h2>
    {status === 'enrolled' ? <p>{t.enabled}</p>
      : status === 'unavailable' ? <p>{t.unavailable}</p> : <>
        <p>{setup ? t.instructions : t.description}</p>
        <form key={setup ? 'confirm' : 'start'} method="post" className="portal-form" onSubmit={submit} aria-busy={running}>
          {setup ? <>
            <div><strong>{t.key}</strong><p className="wrap-anywhere"><code>{setup.secret}</code></p><p>{t.expires}</p></div>
            <label className="portal-field">
              <span>{t.code}</span>
              <input className="portal-input" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6}" maxLength={6} disabled={controlsDisabled} required />
            </label>
            <p>{t.next}</p>
            <button className="portal-button" type="submit" disabled={controlsDisabled}>{t.confirm}</button>
            <button className="portal-secondary" type="button" disabled={controlsDisabled} onClick={cancel}>{t.cancel}</button>
          </> : <>
            <div className="portal-field">
              <label htmlFor="totp-enrollment-password">{t.password}</label>
              <PasswordInput id="totp-enrollment-password" locale={locale} name="password" autoComplete="current-password"
                disabled={controlsDisabled} required />
            </div>
            <button className="portal-button" type="submit" disabled={controlsDisabled}>{t.start}</button>
          </>}
        </form>
        {error && <p className="portal-error" role="alert">{error}</p>}
      </>}
  </section>;
}
