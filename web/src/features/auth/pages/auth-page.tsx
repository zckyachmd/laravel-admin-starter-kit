import { ApiHttpError } from '@/lib/api/errors';
import { Button } from '@/components/ui/button';
import { showPasskeySignIn, signInWithPasskey } from '../api/passkey-sign-in-api';
import { workspacePaths } from '../../../app/portal-paths';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { completeAuthenticator, PortalAccessDenied, readSession, redeemRecoveryCode, signIn, signOut, type Identity } from '../api/auth-api';
import { authError } from '../api/auth-api';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { readRecoveryMode } from '../password-recovery';

type SignedOutNotice = 'expired' | 'passwordChanged' | 'authenticatorEnabled';
type Notice = ReturnType<typeof authError<'checkFailed' | 'signInFailed' | 'signOutFailed' | 'authenticatorFailed'>> | SignedOutNotice | 'recoveryCodeInvalid' | 'authenticatorInvalid' | 'authenticatorEnded' | 'authenticatorFailed' | 'passkeySignInFailed';
type Session =
  | { status: 'checking' }
  | { status: 'unavailable'; notice: Notice }
  | { status: 'access-denied'; notice: Notice }
  | { status: 'authenticator'; recoveryAvailable: boolean; notice?: Notice }
  | { status: 'signed-out'; notice?: Notice }
  | { status: 'signed-in'; identity: Identity; notice?: Notice };

const inputClass = 'portal-input';
const buttonClass = 'portal-button';

type Workspace = {
  identity: Identity;
  signOut: () => Promise<void>;
  updateIdentity: (identity: Identity) => void;
  expireSession: () => void;
  passwordChanged: () => void;
  authenticatorEnabled: () => void;
  busy: boolean;
  notice?: Notice;
};

export function AuthPage({ locale = 'en', renderWorkspace, signedOutView, signedOutNotice }: {
  locale?: Locale; renderWorkspace?: (state: Workspace) => ReactNode; signedOutView?: (notice?: SignedOutNotice) => ReactNode; signedOutNotice?: SignedOutNotice;
}) {
  const copy = authCopy[locale];
  const emailId = useId();
  const authenticatorId = useId();
  const passwordId = useId();
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [usingRecovery, setUsingRecovery] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let controller: AbortController | undefined;

    function checkSession(resumed = false) {
      if (pending.current || (resumed && document.visibilityState !== 'visible')) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      readSession(request.signal).then((identity) => {
        if (request.signal.aborted || pending.current) return;
        setSession((current) => {
          if (resumed && current.status === 'authenticator') return current;
          return identity ? { status: 'signed-in', identity } : {
            status: 'signed-out', notice: resumed && current.status === 'signed-in' ? 'expired' : signedOutNotice,
          };
        });
      }).catch((error: unknown) => {
        if (request.signal.aborted || pending.current) return;
        const notice = authError(error, 'checkFailed');
        setSession(error instanceof PortalAccessDenied ? { status: 'access-denied', notice } : { status: 'unavailable', notice });
      });
    }

    const resume = () => checkSession(true);
    checkSession();
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      controller?.abort();
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [attempt, signedOutNotice]);

  async function submitSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') ?? '');
    const password = String(fields.get('password') ?? '');
    setPasswordVisible(false);
    setUsingRecovery(false);
    pending.current = true;
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const identity = await signIn({ email, password });
      setSession(identity === 'authenticator-required' || identity === 'recovery-available'
        ? { status: 'authenticator', recoveryAvailable: identity === 'recovery-available' }
        : identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'expired' });
    } catch (error) {
      const notice = authError(error, 'signInFailed');
      setSession(error instanceof PortalAccessDenied ? { status: 'access-denied', notice } : { status: 'signed-out', notice });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitPasskey() {
    if (pending.current || session.status !== 'signed-out' || !showPasskeySignIn()) return;
    pending.current = true;
    setBusy(true);
    setSession({ status: 'signed-out' });
    try {
      const identity = await signInWithPasskey();
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'passkeySignInFailed' });
    } catch (error) {
      setSession(error instanceof PortalAccessDenied
        ? { status: 'access-denied', notice: 'forbidden' }
        : { status: 'signed-out', notice: 'passkeySignInFailed' });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitAuthenticator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || session.status !== 'authenticator') return;
    const recoveryAvailable = session.recoveryAvailable;
    const form = event.currentTarget;
    const code = String(new FormData(form).get('code') ?? '');
    form.reset();
    pending.current = true;
    setBusy(true);
    setSession({ status: 'authenticator', recoveryAvailable });
    try {
      const identity = await (usingRecovery ? redeemRecoveryCode(code) : completeAuthenticator(code));
      setSession(identity ? { status: 'signed-in', identity } : { status: 'signed-out', notice: 'authenticatorEnded' });
    } catch (error) {
      const status = error instanceof ApiHttpError ? error.status : undefined;
      if (error instanceof PortalAccessDenied) {
        setSession({ status: 'access-denied', notice: 'forbidden' });
      } else if (status === 401 || status === 404) {
        setSession({ status: 'signed-out', notice: 'authenticatorEnded' });
      } else {
        setSession({
          status: 'authenticator',
          recoveryAvailable,
          notice: status === 422 ? (usingRecovery ? 'recoveryCodeInvalid' : 'authenticatorInvalid') : authError(error, 'authenticatorFailed'),
        });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function submitSignOut(identity?: Identity) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    if (identity) setSession({ status: 'signed-in', identity });
    try {
      await signOut();
      setSession({ status: 'signed-out' });
    } catch (error) {
      const notice = authError(error, 'signOutFailed');
      setSession(identity ? { status: 'signed-in', identity, notice } : { status: 'access-denied', notice });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled' ? session.notice : undefined,
  );

  if (renderWorkspace && session.status === 'signed-in') {
    return renderWorkspace({
      identity: session.identity,
      signOut: () => submitSignOut(session.identity),
      updateIdentity: (identity) => setSession((current) => current.status === 'signed-in'
        ? { status: 'signed-in', identity: { ...current.identity, ...identity } }
        : current),
      expireSession: () => setSession({ status: 'signed-out', notice: 'expired' }),
      passwordChanged: () => setSession({ status: 'signed-out', notice: 'passwordChanged' }),
      authenticatorEnabled: () => setSession({ status: 'signed-out', notice: 'authenticatorEnabled' }),
      busy,
      notice: session.notice,
    });
  }

  return (
    <div className="portal-auth" lang={locale}>
      <a className="portal-auth-skip" href="#portal-auth-content">{copy.skip}</a>
      <header className="portal-auth-header">
        <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span> Laravel Portal Starter Kit</div>
        <a className="portal-secondary portal-auth-language" href={`${workspacePaths.login}?lang=${locale === 'id' ? 'en' : 'id'}`}
          hrefLang={locale === 'id' ? 'en' : 'id'} lang={locale === 'id' ? 'en' : 'id'}
          aria-label={locale === 'id' ? 'English' : 'Bahasa Indonesia'}>{locale === 'id' ? 'EN' : 'ID'}</a>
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
              <button className={buttonClass} type="button" onClick={() => {
                setSession({ status: 'checking' });
                setAttempt((value) => value + 1);
              }}>{copy.retry}</button>
            )}
            {session.status === 'signed-out' && (
              <form method="post" className="portal-form" onSubmit={submitSignIn} aria-busy={busy}>
                <label className="portal-field" htmlFor={emailId}>
                  <span>{copy.email}</span>
                  <input className={inputClass} id={emailId} name="email" type="email" autoComplete="username" required disabled={busy} />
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
              <form method="post" className="portal-form" onSubmit={submitAuthenticator} aria-busy={busy}>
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
                    setSession({ status: 'authenticator', recoveryAvailable: true });
                  }}>{usingRecovery ? copy.useAuthenticator : copy.useRecoveryCode}</button>
                )}
                <button className="portal-secondary" type="button" disabled={busy}
                  onClick={() => setSession({ status: 'signed-out' })}>{copy.authenticatorBack}</button>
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
