import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { PortalLink, usePortalSearchParams } from '@/lib/portal-routing';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { parseLocale, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { workspacePaths } from '@/app/portal-paths';
import { AuthBackButton } from './auth-back-button';
import { AuthNotice } from './auth-notice';
import { showPasskeySignIn } from '../api/passkey-sign-in-api';
import type { useAuthSession } from '../hooks/use-auth-session';
import { isPasswordRecoveryAvailable } from '../password-recovery';

type Auth = ReturnType<typeof useAuthSession>;
type SignedOut = Extract<Auth['session'], { status: 'signed-out' }>;

function KeyIcon() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="15" r="4" /><path d="m11 12 7-7h3v3h-3v3h-3l-2 2" />
  </svg>;
}

export function SignInForm({ locale, auth, notice }: {
  locale: Locale;
  auth: Pick<Auth, 'submitSignIn' | 'submitPasskey' | 'busy' | 'isPending' | 'passkeyPhase'> & { coolingDown?: boolean };
  notice: SignedOut['notice'];
}) {
  const copy = authCopy[locale];
  const [search] = usePortalSearchParams();
  const explicitLanguage = parseLocale(search.get('lang'));
  const languageQuery = explicitLanguage ? `?lang=${explicitLanguage}` : '';
  const passkeyAvailable = showPasskeySignIn() && notice !== 'passkeyUnavailable';
  const recoveryAvailable = isPasswordRecoveryAvailable();
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  const identifierId = useId();
  const passwordId = useId();
  const rememberId = useId();
  const rememberAvailable = authCapabilities().remember_session === true;
  const [method, setMethod] = useState<'password' | 'passkey'>('password');
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState<'identifier' | 'password'>();
  const [dismissPasskeyNotice, setDismissPasskeyNotice] = useState(false);
  const passkeyNotice = notice === 'passkeySignInFailed' || notice === 'passkeyUnavailable' || notice === 'passkeyConnection';
  const passkey = method === 'passkey';
  const signInAgain = notice === 'expired' || notice === 'authenticatorEnded' || notice === 'passwordChanged';
  const phase = auth.passkeyPhase;
  const documentStatus = phase === 'preparing' ? copy.passkeyPreparing
    : phase === 'device' ? copy.passkeyWaiting : phase === 'verifying' ? copy.passkeyVerifying : undefined;

  useEffect(() => {
    if (focusHeading.current) {
      focusHeading.current = false;
      heading.current?.focus();
    }
  }, [method]);

  function selectMethod(next: typeof method) {
    if (auth.isPending()) return;
    focusHeading.current = true;
    setMethod(next);
    setDismissPasskeyNotice(true);
    setError(undefined);
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (auth.coolingDown || auth.isPending()) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const login = String(data.get('identifier') ?? '');
    const password = String(data.get('password') ?? '');
    const missing = !login.trim() ? 'identifier' : !password ? 'password' : undefined;
    setError(missing);
    if (missing) {
      const input = form.elements.namedItem(missing);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }

    void auth.submitSignIn(login, password, rememberAvailable && data.get('remember') === 'on');
  }

  const visibleNotice = passkey ? (passkeyNotice && !dismissPasskeyNotice ? notice : undefined) : (passkeyNotice ? undefined : notice);
  const passkeyUnavailable = !passkeyAvailable || visibleNotice === 'passkeyUnavailable';

  return (
    <>
      {passkey && <AuthBackButton className="auth-back--top" disabled={auth.busy}
        onClick={() => selectMethod('password')}>{copy.passkeyBack}</AuthBackButton>}
      <h1 ref={heading} tabIndex={-1} id="auth-title" className="ui-title">
        {passkey ? copy.passkeySignIn : signInAgain ? copy.signInAgain : copy.signInTitle}
      </h1>
      <p className="ui-muted portal-sign-in-description">{passkey ? copy.passkeyDescription : copy.description}</p>
      {!passkey && visibleNotice && (
        visibleNotice === 'passwordChanged' || visibleNotice === 'authenticatorEnabled' || visibleNotice === 'expired'
          ? <AuthNotice>{copy[visibleNotice]}</AuthNotice>
          : <AuthNotice tone="destructive">{copy[visibleNotice]}</AuthNotice>
      )}

      {passkey ? (
        <div className="ui-form">
          <div className="auth-passkey-panel">
            <span className="auth-passkey-icon"><KeyIcon /></span>
            <div>
              <p className="auth-passkey-title">{copy.passkeyDeviceTitle}</p>
              <p className="ui-muted text-sm">{copy.passkeyDeviceHint}</p>
            </div>
          </div>
          {visibleNotice && <AuthNotice tone="destructive">{copy[visibleNotice]}</AuthNotice>}
          {documentStatus && (
            <p role="status" className="flex items-center gap-2 text-sm text-[var(--muted)]">
              <span aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-e-transparent motion-reduce:animate-none" />
              {documentStatus}
            </p>
          )}
          {!passkeyUnavailable && (
            <Button className="flex w-full items-center justify-center gap-2" disabled={auth.busy || auth.coolingDown}
              onClick={() => {
                if (auth.isPending()) return;
                setDismissPasskeyNotice(false);
                void auth.submitPasskey();
              }}>
              {documentStatus ?? (visibleNotice ? copy.passkeyRetry : copy.passkeyContinue)}
            </Button>
          )}
        </div>
      ) : (
        <form method="post" noValidate className="ui-form" onSubmit={submitPassword} aria-busy={auth.busy}>
          <Field>
            <FieldLabel htmlFor={identifierId}>{copy.identifier}</FieldLabel>
            <input className="ui-input" id={identifierId} name="identifier" type="text" autoCapitalize="none" spellCheck={false}
              maxLength={254} autoComplete="username" required readOnly={auth.busy} value={identifier}
              aria-invalid={error === 'identifier' || undefined}
              aria-describedby={error === 'identifier' ? identifierId + '-error' : undefined}
              onChange={(event) => {
                setIdentifier(event.currentTarget.value);
                if (error === 'identifier') setError(undefined);
              }} />
            {error === 'identifier' && <FieldError id={identifierId + '-error'}>{copy.identifierRequired}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor={passwordId}>{copy.password}</FieldLabel>
            <PasswordInput id={passwordId} name="password" locale={locale}
              autoComplete="current-password" required readOnly={auth.busy} aria-invalid={error === 'password' || undefined}
              aria-describedby={error === 'password' ? passwordId + '-error' : undefined}
              onChange={() => { if (error === 'password') setError(undefined); }} />
            {error === 'password' && <FieldError id={passwordId + '-error'}>{copy.passwordRequired}</FieldError>}
          </Field>
          {(rememberAvailable || recoveryAvailable) && (
            <div className="portal-sign-in-options">
              {rememberAvailable && (
                <label htmlFor={rememberId} className="flex min-h-11 items-center gap-2 text-sm">
                  <Checkbox id={rememberId} name="remember" disabled={auth.busy} />
                  {copy.rememberSession}
                </label>
              )}
              {recoveryAvailable && (
                <PortalLink viewTransition className="ms-auto inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                  to={workspacePaths.forgotPassword + languageQuery}>{copy.forgotPassword}</PortalLink>
              )}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={auth.busy || auth.coolingDown}>{auth.busy ? copy.signingIn : copy.signIn}</Button>
          {passkeyAvailable && (
            <>
              <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
                <span aria-hidden="true" className="h-px flex-1 bg-[var(--line)]" />{copy.signInOr}
                <span aria-hidden="true" className="h-px flex-1 bg-[var(--line)]" />
              </div>
              <Button variant="secondary" className="portal-sign-in-alternate flex w-full items-center justify-center gap-2"
                disabled={auth.busy} onClick={() => selectMethod('passkey')}>
                <KeyIcon />{copy.passkeySignIn}
              </Button>
            </>
          )}
          {authCapabilities().registration === true && <PortalLink viewTransition className="text-center text-sm font-semibold underline underline-offset-4"
            to={workspacePaths.register + languageQuery}>{locale === 'id' ? 'Buat akun' : 'Create an account'}</PortalLink>}
        </form>
      )}
    </>
  );
}
