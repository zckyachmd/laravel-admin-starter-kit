import { ApiHttpError } from '@/lib/api/errors';
import { useAuthCooldown } from '../hooks/use-auth-cooldown';
import { newPasswordError } from '@/lib/password-validation';
import { AuthFooter } from './auth-footer';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { PasswordInput } from '@/components/password-input';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { recoveryCopy as enRecoveryCopy } from '@/locales/en/password-recovery';
import { recoveryCopy as idRecoveryCopy } from '@/locales/id/password-recovery';
import { AuthBackButton } from './auth-back-button';
import { AuthHeader } from './auth-header';
import { AuthNotice } from './auth-notice';
import { recoveryError, type RecoveryLink, type RequestPasswordReset, type ResetPassword } from '../password-recovery';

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
  submit: ((fields: FormData) => Promise<{ status: number; retryAfter?: string | null; passwordPolicy?: boolean; passwordReused?: boolean }>) | null;
}) {
  const copy = locale === 'id' ? idRecoveryCopy : enRecoveryCopy;
  const auth = authCopy[locale];
  const cooldown = useAuthCooldown(locale);
  const isReset = mode === 'reset';
  const prefix = useId();
  const titleId = prefix + '-title';
  const statusId = prefix + '-status';
  const fieldErrorId = prefix + '-field-error';
  const nextAction = useRef<HTMLButtonElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const restarting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<ReturnType<typeof recoveryError> | 'mismatch' | 'passwordTooShort' | 'passwordLength' | 'passwordPolicy' | 'passwordReused'>();
  const invalidLink = submit === null || error === 'invalidLink';
  const unavailable = error === 'unavailable';
  const showForm = !invalidLink && !unavailable && !complete;
  const passwordError = error === 'passwordTooShort' || error === 'passwordLength' || error === 'passwordPolicy' || error === 'passwordReused';
  const confirmationError = error === 'mismatch';
  const emailError = error === 'invalidEmail';
  const fieldError = passwordError || confirmationError || emailError;
  const errorMessage = invalidLink ? copy.invalidLink : error && !fieldError ? copy[error] : undefined;
  const statusMessage = complete ? copy[isReset ? 'resetDone' : 'requested'] : undefined;
  const title = complete ? copy[isReset ? 'resetCompleteTitle' : 'requestCompleteTitle']
    : invalidLink ? copy.invalidLinkTitle : unavailable ? copy.unavailableTitle : copy[mode];

  useEffect(() => {
    if (!busy && (complete || invalidLink || unavailable)) nextAction.current?.focus();
  }, [busy, complete, invalidLink, unavailable]);

  useEffect(() => {
    if (showForm && restarting.current) {
      restarting.current = false;
      emailField.current?.focus();
    }
  }, [showForm]);

  function markFieldError(form: HTMLFormElement, field: string, value: 'mismatch' | 'passwordTooShort' | 'passwordLength' | 'passwordPolicy' | 'passwordReused' | 'invalidEmail') {
    setError(value);
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submit || !showForm || cooldown.isBlocked()) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (isReset) {
      const password = String(fields.get('password') ?? '');
      const format = newPasswordError(password);
      if (format) {
        markFieldError(form, 'password', format === 'tooShort' ? 'passwordTooShort' : 'passwordLength');
        return;
      }
      if (password !== fields.get('password_confirmation')) {
        markFieldError(form, 'password_confirmation', 'mismatch');
        return;
      }
    }

    if (!cooldown.begin()) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await submit(fields);
      if (!cooldown.isActive()) return;
      if (result.status === 429) {
        cooldown.observe(new ApiHttpError(429, result.retryAfter));
        return;
      }
      if (result.status === (isReset ? 204 : 202)) {
        setComplete(true);
      } else if (result.passwordReused) {
        markFieldError(form, 'password', 'passwordReused');
      } else if (result.passwordPolicy) {
        markFieldError(form, 'password', 'passwordPolicy');
      } else {
        const failure = recoveryError(result.status, mode);
        if (failure === 'invalidEmail') markFieldError(form, 'email', failure);
        else setError(failure);
      }
    } catch (failure) {
      if (!cooldown.isActive() || cooldown.observe(failure)) return;
      setError(recoveryError(undefined, mode));
    } finally {
      cooldown.finish();
      if (cooldown.isActive()) setBusy(false);
    }
  }

  return (
    <div className={complete ? "auth auth--design auth--recovery-complete" : "auth auth--design"} lang={locale}>
      <a className="auth-skip" href="#auth-recovery-content">{auth.skip}</a>
      <AuthHeader locale={locale} onChangeLocale={onChangeLocale} disabled={busy} />
      <main className="auth-content" id="auth-recovery-content" tabIndex={-1}>
        <section className="auth-card" aria-labelledby={titleId}>
          {!complete && <div className="auth-intro" aria-hidden="true">
            <p className="auth-eyebrow">{auth.workspace}</p>
            <p className="auth-welcome">{auth.welcome}</p>
            <p className="auth-intro-note">{auth.introNote}</p>
            <svg className="auth-motif" viewBox="0 0 420 292" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 103 210 20l198 83-198 83ZM12 132l198-83 198 83-198 83ZM12 161l198-83 198 83-198 83ZM12 190l198-83 198 83-198 83Z" />
            </svg>
          </div>}
          <div className="auth-body">
            {!complete && <AuthBackButton ref={invalidLink ? undefined : nextAction} className="auth-back--top" disabled={busy}
              aria-describedby={unavailable ? statusId : undefined} onClick={() => { if (!busy) onBack(); }}>
              {copy.back}
            </AuthBackButton>}
            {complete ? <div className="auth-recovery-result-heading">
              <span className="auth-recovery-confirm-icon" data-recovery-mode={mode} aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  {isReset ? <path d="m5 12 4 4L19 6" /> : <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></>}
                </svg>
              </span>
              <h1 id={titleId} className="ui-title">{title}</h1>
            </div> : <h1 id={titleId} className="ui-title">{title}</h1>}
            {showForm && <p className="ui-muted">{copy[isReset ? 'resetDescription' : 'requestDescription']}</p>}
            {errorMessage && <AuthNotice id={statusId} tone="destructive">{errorMessage}</AuthNotice>}
            {statusMessage && <p className="ui-muted auth-recovery-result-description" role="status" id={statusId}>{statusMessage}</p>}
            {showForm && (
              <form method="post" className="ui-form" onSubmit={handleSubmit} aria-busy={busy}
                onChange={() => {
                  if (fieldError) setError(undefined);
                }}>
                {isReset ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor={prefix + '-password'}>{copy.password}</FieldLabel>
                      <PasswordInput id={prefix + '-password'} name="password" autoComplete="new-password" required readOnly={busy}
                        locale={locale}
                        aria-invalid={passwordError || undefined} aria-describedby={passwordError ? fieldErrorId : undefined} />
                      {passwordError && <FieldError id={fieldErrorId}>{copy[error]}</FieldError>}
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={prefix + '-confirmation'}>{copy.confirmation}</FieldLabel>
                      <PasswordInput id={prefix + '-confirmation'} name="password_confirmation" autoComplete="new-password" required readOnly={busy}
                        locale={locale}
                        aria-invalid={confirmationError || undefined} aria-describedby={confirmationError ? fieldErrorId : undefined} />
                      {confirmationError && <FieldError id={fieldErrorId}>{copy[error]}</FieldError>}
                    </Field>
                  </>
                ) : (
                  <Field>
                    <FieldLabel htmlFor={prefix + '-email'}>{copy.email}</FieldLabel>
                    <input ref={emailField} id={prefix + '-email'} className="ui-input" name="email" type="email" autoComplete="email"
                      required readOnly={busy} aria-invalid={emailError || undefined} aria-describedby={emailError ? fieldErrorId : undefined} />
                    {emailError && <FieldError id={fieldErrorId}>{copy[error]}</FieldError>}
                  </Field>
                )}
                <Button className="w-full" type="submit" disabled={busy || cooldown.coolingDown}>
                  {copy[isReset ? (busy ? 'saving' : 'save') : (busy ? 'sending' : 'send')]}
                </Button>
              </form>
            )}
            {invalidLink && onRequestNewLink && (
              <Button ref={nextAction} className="mt-4 w-full" aria-describedby={statusId} onClick={onRequestNewLink}>
                {copy.requestNewLink}
              </Button>
            )}
            {complete && <div className="auth-recovery-next">
              {!isReset && <p className="ui-muted">{copy.checkSpam}</p>}
              <Button ref={nextAction} aria-describedby={statusId} onClick={onBack}>{copy.back}</Button>
              {!isReset && <Button variant="ghost" className="auth-recovery-restart" onClick={() => { restarting.current = true; setComplete(false); }}>
                {copy.useDifferentEmail}
              </Button>}
            </div>}
          </div>
        </section>
      </main>
      <AuthFooter locale={locale} />
    </div>
  );
}
