import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/shared/password-input';
import { alternativeLocale, localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { recoveryCopy } from '@/locales/password-recovery';
import { AuthThemeToggle } from './auth-theme-toggle';
import { readRecoveryMode, recoveryError, type RecoveryLink, type RequestPasswordReset, type ResetPassword } from '../password-recovery';

type Navigation = { locale?: Locale; onBack: () => void; onChangeLocale: (locale: Locale) => void };

export function RequestPasswordResetForm({ request, ...navigation }: Navigation & { request: RequestPasswordReset }) {
  return (
    <RecoveryForm {...navigation} mode="request"
      submit={(fields) => request({ email: String(fields.get('email') ?? '') })} />
  );
}

export function ResetPasswordForm({ link, reset, onRequestNewLink, ...navigation }: Navigation & {
  link: RecoveryLink | null;
  reset: ResetPassword;
  onRequestNewLink: () => void;
}) {
  return (
    <RecoveryForm {...navigation} mode="reset" onRequestNewLink={onRequestNewLink}
      submit={link && ((fields) => reset({
        ...link,
        password: String(fields.get('password') ?? ''),
        password_confirmation: String(fields.get('password_confirmation') ?? ''),
      }))} />
  );
}

function RecoveryForm({ locale = 'en', onBack, onChangeLocale, onRequestNewLink, mode, submit }: Navigation & {
  mode: 'request' | 'reset';
  onRequestNewLink?: () => void;
  submit: ((fields: FormData) => Promise<{ status: number; passwordPolicy?: boolean }>) | null;
}) {
  const copy = recoveryCopy[locale];
  const auth = authCopy[locale];
  const nextLocale = alternativeLocale(locale);
  const isReset = mode === 'reset';
  const prefix = useId();
  const titleId = prefix + '-title';
  const statusId = prefix + '-status';
  const fieldErrorId = prefix + '-field-error';
  const pending = useRef(false);
  const nextAction = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<ReturnType<typeof recoveryError> | 'mismatch' | 'passwordLength' | 'passwordPolicy'>();
  const invalidLink = submit === null || error === 'invalidLink';
  const unavailable = error === 'unavailable';
  const showForm = !invalidLink && !unavailable && !complete;
  const fieldError = error === 'mismatch' || error === 'passwordLength' || error === 'passwordPolicy' || error === 'invalidEmail';
  const passwordError = error === 'passwordLength' || error === 'passwordPolicy';
  const confirmationError = error === 'mismatch';
  const emailError = error === 'invalidEmail';
  const errorMessage = invalidLink ? copy.invalidLink : error && !fieldError ? copy[error] : undefined;
  const preview = !isReset && readRecoveryMode() === 'preview';
  const statusMessage = complete ? copy[isReset ? 'resetDone' : preview ? 'requestedPreview' : 'requested'] : undefined;
  const title = complete ? copy[isReset ? 'resetCompleteTitle' : preview ? 'previewCompleteTitle' : 'requestCompleteTitle']
    : invalidLink ? copy.invalidLinkTitle : unavailable ? copy.unavailableTitle : copy[mode];

  useEffect(() => {
    if (!busy && (complete || invalidLink || unavailable)) nextAction.current?.focus();
  }, [busy, complete, invalidLink, unavailable]);

  function markFieldError(form: HTMLFormElement, field: string, value: 'mismatch' | 'passwordLength' | 'passwordPolicy' | 'invalidEmail') {
    setError(value);
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submit || pending.current || !showForm) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (isReset) {
      const password = String(fields.get('password') ?? '');
      if (new TextEncoder().encode(password).length > 72 || password.includes('\0')) {
        markFieldError(form, 'password', 'passwordLength');
        return;
      }
      if (password !== fields.get('password_confirmation')) {
        markFieldError(form, 'password_confirmation', 'mismatch');
        return;
      }
    }

    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await submit(fields);
      if (result.status === (isReset ? 204 : 202)) {
        setComplete(true);
      } else if (result.passwordPolicy) {
        markFieldError(form, 'password', 'passwordPolicy');
      } else {
        const failure = recoveryError(result.status, mode);
        if (failure === 'invalidEmail') markFieldError(form, 'email', failure);
        else setError(failure);
      }
    } catch {
      setError(recoveryError(undefined, mode));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="portal-auth" lang={locale}>
      <a className="portal-auth-skip" href="#portal-recovery-content">{auth.skip}</a>
      <header className="portal-auth-header">
        <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span> Laravel Portal Starter Kit</div>
        <div className="portal-auth-header-controls">
          <Button variant="secondary" className="portal-auth-language" lang={nextLocale}
            aria-label={localeNames[nextLocale]} disabled={busy} onClick={() => onChangeLocale(nextLocale)}>
            {nextLocale.toUpperCase()}
          </Button>
          <AuthThemeToggle locale={locale} />
        </div>
      </header>
      <main className="portal-auth-content" id="portal-recovery-content" tabIndex={-1}>
        <section className="portal-auth-card" aria-labelledby={titleId}>
          <div className="portal-auth-intro" aria-hidden="true">
            <p className="portal-auth-eyebrow">{auth.workspace}</p>
            <p className="portal-auth-welcome">{auth.welcome}</p>
            <p className="portal-auth-intro-note">{auth.introNote}</p>
            <svg className="portal-auth-motif" viewBox="0 0 420 292" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 103 210 20l198 83-198 83ZM12 132l198-83 198 83-198 83ZM12 161l198-83 198 83-198 83ZM12 190l198-83 198 83-198 83Z" />
            </svg>
          </div>
          <div className="portal-auth-body">
            <h1 id={titleId} className="portal-title">{title}</h1>
            {showForm && <p className="portal-muted">{copy[isReset ? 'resetDescription' : 'requestDescription']}</p>}
            {errorMessage && <p id={statusId} className="portal-error" role="alert">{errorMessage}</p>}
            {statusMessage && <p id={statusId} className="portal-muted mt-4" role="status">{statusMessage}</p>}
            {showForm && (
              <form method="post" className="portal-form" onSubmit={handleSubmit} aria-busy={busy}
                onChange={() => {
                  if (fieldError) setError(undefined);
                }}>
                {isReset ? (
                  <>
                    <div className="portal-field">
                      <label htmlFor={prefix + '-password'}>{copy.password}</label>
                      <PasswordInput id={prefix + '-password'} name="password" autoComplete="new-password" required readOnly={busy}
                        showLabel={auth.showPassword} hideLabel={auth.hidePassword}
                        aria-invalid={passwordError || undefined} aria-describedby={passwordError ? fieldErrorId : undefined} />
                      {passwordError && <p id={fieldErrorId} className="text-sm text-[var(--destructive)]" role="alert">{copy[error]}</p>}
                    </div>
                    <div className="portal-field">
                      <label htmlFor={prefix + '-confirmation'}>{copy.confirmation}</label>
                      <PasswordInput id={prefix + '-confirmation'} name="password_confirmation" autoComplete="new-password" required readOnly={busy}
                        showLabel={auth.showPassword} hideLabel={auth.hidePassword}
                        aria-invalid={confirmationError || undefined} aria-describedby={confirmationError ? fieldErrorId : undefined} />
                      {confirmationError && <p id={fieldErrorId} className="text-sm text-[var(--destructive)]" role="alert">{copy[error]}</p>}
                    </div>
                  </>
                ) : (
                  <div className="portal-field">
                    <label htmlFor={prefix + '-email'}>{copy.email}</label>
                    <input id={prefix + '-email'} className="portal-input" name="email" type="email" autoComplete="email"
                      required readOnly={busy} aria-invalid={emailError || undefined} aria-describedby={emailError ? fieldErrorId : undefined} />
                    {emailError && <p id={fieldErrorId} className="text-sm text-[var(--destructive)]" role="alert">{copy[error]}</p>}
                  </div>
                )}
                <Button className="w-full" type="submit" disabled={busy}>
                  {copy[isReset ? (busy ? 'saving' : 'save') : (busy ? 'sending' : 'send')]}
                </Button>
              </form>
            )}
            {invalidLink && onRequestNewLink && (
              <Button ref={nextAction} className="mt-4 w-full" aria-describedby={statusId} onClick={onRequestNewLink}>
                {copy.requestNewLink}
              </Button>
            )}
            <Button ref={invalidLink ? undefined : nextAction} variant="secondary" className="mt-4" disabled={busy}
              aria-describedby={statusMessage || unavailable ? statusId : undefined}
              onClick={() => { if (!pending.current) onBack(); }}>
              {copy.back}
            </Button>
          </div>
        </section>
      </main>
      <footer className="portal-auth-footer">© {new Date().getFullYear()} Laravel Portal Starter Kit</footer>
    </div>
  );
}
