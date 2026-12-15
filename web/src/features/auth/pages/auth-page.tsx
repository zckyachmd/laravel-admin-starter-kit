import { Button } from '@/components/ui/button';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { alternativeLocale, localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { showPasskeySignIn } from '../api/passkey-sign-in-api';
import { workspacePaths } from '../../../app/portal-paths';
import { useAuthSession, type SignedOutNotice } from '../hooks/use-auth-session';
import { readRecoveryMode } from '../password-recovery';

const inputClass = 'portal-input';
const buttonClass = 'portal-button';

type Workspace = NonNullable<ReturnType<typeof useAuthSession>['workspace']>;

export function AuthPage({ locale = 'en', renderWorkspace, signedOutView, signedOutNotice }: {
  locale?: Locale; renderWorkspace?: (state: Workspace) => ReactNode; signedOutView?: (notice?: SignedOutNotice) => ReactNode; signedOutNotice?: SignedOutNotice;
}) {
  const nextLocale = alternativeLocale(locale);
  const copy = authCopy[locale];
  const identifierId = useId();
  const authenticatorId = useId();
  const passwordId = useId();
  const [usingRecovery, setUsingRecovery] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const { session, workspace, busy, isPending, submitSignIn, submitPasskey, submitAuthenticator, submitSignOut,
    retry, clearAuthenticatorNotice, leaveAuthenticator } = useAuthSession(signedOutNotice);

  function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending()) return;
    const fields = new FormData(event.currentTarget);
    setPasswordVisible(false);
    setUsingRecovery(false);
    void submitSignIn(String(fields.get('identifier') ?? ''), String(fields.get('password') ?? ''));
  }

  function handleAuthenticator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending() || session.status !== 'authenticator') return;
    const form = event.currentTarget;
    const code = String(new FormData(form).get('code') ?? '');
    form.reset();
    void submitAuthenticator(code, usingRecovery);
  }

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled' ? session.notice : undefined,
  );

  if (renderWorkspace && workspace) return renderWorkspace(workspace);

  return (
    <div className="portal-auth" lang={locale}>
      <a className="portal-auth-skip" href="#portal-auth-content">{copy.skip}</a>
      <header className="portal-auth-header">
        <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span> Laravel Portal Starter Kit</div>
        <a className="portal-secondary portal-auth-language" href={`${workspacePaths.login}?lang=${nextLocale}`}
          hrefLang={nextLocale} lang={nextLocale}
          aria-label={localeNames[nextLocale]}>{nextLocale.toUpperCase()}</a>
      </header>
      <main className="portal-auth-content" id="portal-auth-content" tabIndex={-1}>
        <section className="portal-auth-card" aria-labelledby="portal-auth-title">
          <div className="portal-auth-intro" aria-hidden="true">
            <p className="portal-auth-eyebrow">{copy.workspace}</p>
            <p className="portal-auth-welcome">{copy.welcome}</p>
            <p className="portal-auth-intro-note">{copy.introNote}</p>
            <svg className="portal-auth-motif" viewBox="0 0 420 292" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 103 210 20l198 83-198 83ZM12 132l198-83 198 83-198 83ZM12 161l198-83 198 83-198 83ZM12 190l198-83 198 83-198 83Z" />
            </svg>
          </div>
          <div className="portal-auth-body">
            <h1 id="portal-auth-title" className="portal-title">{session.status === 'signed-out' ? copy.signInTitle : session.status === 'authenticator' ? copy.authenticator : copy.session}</h1>
            {session.status === 'signed-out' && <p className="portal-muted">{copy.description}</p>}
            {'notice' in session && session.notice && (session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled'
              ? <p role="status">{copy[session.notice]}</p>
              : <p className="portal-error" role="alert">{copy[session.notice]}</p>)}
            {session.status === 'checking' && <p role="status">{copy.checking}</p>}
            {session.status === 'access-denied' && (
              <Button type="button" disabled={busy} onClick={() => void submitSignOut()}>{copy.signOut}</Button>
            )}
            {session.status === 'unavailable' && (
              <button className={buttonClass} type="button" onClick={retry}>{copy.retry}</button>
            )}
            {session.status === 'signed-out' && (
              <form method="post" className="portal-form" onSubmit={handleSignIn} aria-busy={busy}>
                <label className="portal-field" htmlFor={identifierId}>
                  <span>{copy.identifier}</span>
                  <input className={inputClass} id={identifierId} name="identifier" type="text" autoCapitalize="none" spellCheck={false} maxLength={254} autoComplete="username" required disabled={busy} />
                </label>
                <div className="portal-field">
                  <label htmlFor={passwordId}>{copy.password}</label>
                  <div className="portal-password-field">
                    <input className={inputClass} id={passwordId} name="password" type={passwordVisible ? 'text' : 'password'}
                      autoComplete="current-password" required disabled={busy} />
                    <button type="button" aria-controls={passwordId} aria-label={passwordVisible ? copy.hidePassword : copy.showPassword}
                      className="portal-secondary portal-password-toggle" disabled={busy}
                      onClick={() => setPasswordVisible((visible) => !visible)}>
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M2 12s3.5-5.5 10-5.5S22 12 22 12s-3.5 5.5-10 5.5S2 12 2 12Z" />
                        <circle cx="12" cy="12" r="2.5" />
                        {passwordVisible && <path d="m4 4 16 16" />}
                      </svg>
                    </button>
                  </div>
                </div>
                <button className={buttonClass + ' w-full'} type="submit" disabled={busy}>{busy ? copy.signingIn : copy.signIn}</button>
                {readRecoveryMode() && <a className="portal-secondary" href={workspacePaths.forgotPassword + `?lang=${locale}`}>{copy.forgotPassword}</a>}
              </form>
            )}
            {session.status === 'signed-out' && showPasskeySignIn() && (
              <Button variant="secondary" className="mt-3 w-full" disabled={busy} onClick={() => void submitPasskey()}>
                {copy.passkeySignIn}
              </Button>
            )}
            {session.status === 'authenticator' && (
              <form method="post" className="portal-form" onSubmit={handleAuthenticator} aria-busy={busy}>
                <p className="portal-muted" id={authenticatorId + '-hint'}>{usingRecovery ? copy.recoveryCodeDescription : copy.authenticatorDescription}</p>
                <label className="portal-field" htmlFor={authenticatorId}>
                  <span>{usingRecovery ? copy.recoveryCodeLabel : copy.authenticatorCode}</span>
                  <input className={inputClass} key={String(usingRecovery)} id={authenticatorId} name="code" type="text"
                    inputMode={usingRecovery ? 'text' : 'numeric'} spellCheck={false}
                    autoComplete={usingRecovery ? 'off' : 'one-time-code'}
                    pattern={usingRecovery ? '[A-Za-z0-9]{10}-[A-Za-z0-9]{10}' : '[0-9]{6}'}
                    maxLength={usingRecovery ? 21 : 6} required disabled={busy}
                    aria-describedby={authenticatorId + '-hint'} />
                </label>
                <button className={buttonClass + ' w-full'} type="submit" disabled={busy}>
                  {busy ? copy.authenticatorVerifying : copy.authenticatorVerify}
                </button>
                {session.recoveryAvailable && (
                  <button className="portal-secondary" type="button" disabled={busy} onClick={() => {
                    setUsingRecovery(!usingRecovery);
                    clearAuthenticatorNotice();
                  }}>{usingRecovery ? copy.useAuthenticator : copy.useRecoveryCode}</button>
                )}
                <button className="portal-secondary" type="button" disabled={busy}
                  onClick={leaveAuthenticator}>{copy.authenticatorBack}</button>
              </form>
            )}
            {session.status === 'signed-in' && (
              <>
                <div className="wrap-anywhere">
                  <p className="font-semibold">{session.identity.name}</p>
                  <p>{session.identity.email}</p>
                </div>
                <button className={buttonClass} type="button" disabled={busy} onClick={() => void submitSignOut(session.identity)}>
                  {busy ? copy.signingOut : copy.signOut}
                </button>
              </>
            )}
          </div>
        </section>
      </main>
      <footer className="portal-auth-footer">© {new Date().getFullYear()} Laravel Portal Starter Kit</footer>
    </div>
  );
}
