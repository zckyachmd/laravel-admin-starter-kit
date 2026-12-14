import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AuthLocale } from '../auth-copy';
import { recoveryCopy } from '../password-recovery-copy';
import { readRecoveryMode, recoveryError, type RecoveryLink, type RequestPasswordReset, type ResetPassword } from '../password-recovery';

type Navigation = { locale?: AuthLocale; onBack: () => void };

export function RequestPasswordResetForm({ locale, onBack, request }: Navigation & { request: RequestPasswordReset }) {
  return (
    <RecoveryForm locale={locale} onBack={onBack} mode="request"
      submit={(fields) => request({ email: String(fields.get('email') ?? '') })} />
  );
}

export function ResetPasswordForm({ locale, onBack, link, reset }: Navigation & {
  link: RecoveryLink | null;
  reset: ResetPassword;
}) {
  return (
    <RecoveryForm locale={locale} onBack={onBack} mode="reset"
      submit={link && ((fields) => reset({
        ...link,
        password: String(fields.get('password') ?? ''),
        password_confirmation: String(fields.get('password_confirmation') ?? ''),
      }))} />
  );
}

function RecoveryForm({ locale = 'en', onBack, mode, submit }: Navigation & {
  mode: 'request' | 'reset';
  submit: ((fields: FormData) => Promise<{ status: number; passwordPolicy?: boolean }>) | null;
}) {
  const copy = recoveryCopy[locale];
  const isReset = mode === 'reset';
  const pending = useRef(false);
  const backButton = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<ReturnType<typeof recoveryError> | 'mismatch' | 'passwordLength' | 'passwordPolicy'>();
  const showForm = submit !== null && !complete;
  const errorMessage = submit === null ? copy.invalidLink : error && copy[error];
  const statusMessage = busy ? copy[isReset ? 'saving' : 'sending']
    : complete ? copy[isReset ? 'resetDone' : readRecoveryMode() === 'preview' ? 'requestedPreview' : 'requested'] : '';

  useEffect(() => {
    if (complete) backButton.current?.focus();
  }, [complete]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submit || pending.current || complete) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (isReset) {
      const password = String(fields.get('password') ?? '');
      if (new TextEncoder().encode(password).length > 72 || password.includes('\0')) {
        setError('passwordLength');
        return;
      }
      if (password !== fields.get('password_confirmation')) {
        setError('mismatch');
        return;
      }
    }

    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await submit(fields);
      const { status } = result;
      if (status === (isReset ? 204 : 202)) setComplete(true);
      else setError(result.passwordPolicy ? 'passwordPolicy' : recoveryError(status, mode));
    } catch {
      setError(recoveryError(undefined, mode));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="portal-auth" lang={locale}>
      <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span> Laravel Portal Starter Kit</div>
      <div className="portal-auth-card">
        <h1 className="portal-title">{copy[mode]}</h1>
        <p id={errorId} className={errorMessage ? 'portal-error' : undefined} role="alert">{errorMessage}</p>
        <p role="status">{statusMessage}</p>
        {showForm && (
          <form method="post" className="portal-form" onSubmit={handleSubmit} aria-busy={busy}
            onChange={() => {
              if (error === 'mismatch' || error === 'passwordLength' || error === 'passwordPolicy') setError(undefined);
            }}>
            {isReset ? (
              <>
                <RecoveryField name="password" type="password" busy={busy}
                  errorId={error === 'passwordLength' || error === 'passwordPolicy' ? errorId : undefined}>{copy.password}</RecoveryField>
                <RecoveryField name="password_confirmation" type="password" busy={busy}
                  errorId={error === 'mismatch' ? errorId : undefined}>{copy.confirmation}</RecoveryField>
              </>
            ) : (
              <RecoveryField name="email" type="email" busy={busy}>{copy.email}</RecoveryField>
            )}
            <button className="portal-button w-full aria-disabled:cursor-wait aria-disabled:opacity-60"
              type="submit" aria-disabled={busy || undefined}>
              {copy[isReset ? 'save' : 'send']}
            </button>
          </form>
        )}
        <button ref={backButton} className="portal-secondary mt-4" type="button" disabled={busy}
          aria-describedby={submit === null ? errorId : undefined} onClick={() => {
            if (!pending.current) onBack();
          }}>
          {showForm ? copy.cancel : copy.back}
        </button>
      </div>
    </main>
  );
}

function RecoveryField({ name, type, busy, errorId, children }: {
  name: string;
  type: 'email' | 'password';
  busy: boolean;
  errorId?: string;
  children: ReactNode;
}) {
  return (
    <label className="portal-field">
      <span>{children}</span>
      <input className="portal-input" name={name} type={type} autoComplete={type === 'email' ? 'email' : 'new-password'}
        required readOnly={busy} aria-invalid={errorId ? true : undefined} aria-describedby={errorId} />
    </label>
  );
}
