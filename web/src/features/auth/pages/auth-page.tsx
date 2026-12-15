import { AuthThemeToggle } from '../components/auth-theme-toggle';
import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { alternativeLocale, localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { AuthenticatorForm } from '../components/authenticator-form';
import { SignInForm } from '../components/sign-in-form';
import { workspacePaths } from '../../../app/portal-paths';
import { useAuthSession, type SignedOutNotice } from '../hooks/use-auth-session';

type Workspace = NonNullable<ReturnType<typeof useAuthSession>['workspace']>;

export function AuthPage({ locale = 'en', renderWorkspace, signedOutView, signedOutNotice }: {
  locale?: Locale; renderWorkspace?: (state: Workspace) => ReactNode; signedOutView?: (notice?: SignedOutNotice) => ReactNode; signedOutNotice?: SignedOutNotice;
}) {
  const nextLocale = alternativeLocale(locale);
  const copy = authCopy[locale];
  const auth = useAuthSession(signedOutNotice);
  const { session, workspace, busy, submitAuthenticator, submitSignOut,
    retry, clearAuthenticatorNotice, leaveAuthenticator } = auth;

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled' ? session.notice : undefined,
  );

  if (renderWorkspace && workspace) return renderWorkspace(workspace);

  const gate = session.status === 'checking' || session.status === 'unavailable' || session.status === 'access-denied';

  const title = session.status === 'authenticator' ? copy.authenticator
    : session.status === 'checking' ? copy.checkingTitle
      : session.status === 'unavailable' ? copy.checkFailedTitle
        : session.status === 'access-denied' ? copy.accessDeniedTitle : copy.session;

  return (
    <div className={gate ? 'portal-auth portal-auth--design portal-auth--gate' : 'portal-auth portal-auth--design'} lang={locale}>
      <a className="portal-auth-skip" href="#portal-auth-content">{copy.skip}</a>
      <header className="portal-auth-header">
        <div className="portal-brand"><span aria-hidden="true" className="portal-mark">P</span> Laravel Portal Starter Kit</div>
        <div className="portal-auth-header-controls">
          <a className="portal-secondary portal-auth-language" href={`${workspacePaths.login}?lang=${nextLocale}`}
          hrefLang={nextLocale} lang={nextLocale}
          aria-label={localeNames[nextLocale]}>{nextLocale.toUpperCase()}</a>
          <AuthThemeToggle locale={locale} />
        </div>
      </header>
      <main className="portal-auth-content" id="portal-auth-content" tabIndex={-1}>
        <section className="portal-auth-card" aria-labelledby="portal-auth-title">
          {!gate && <div className="portal-auth-intro" aria-hidden="true">
            <p className="portal-auth-eyebrow">{copy.workspace}</p>
            <p className="portal-auth-welcome">{copy.welcome}</p>
            <p className="portal-auth-intro-note">{copy.introNote}</p>
            <svg className="portal-auth-motif" viewBox="0 0 420 292" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 103 210 20l198 83-198 83ZM12 132l198-83 198 83-198 83ZM12 161l198-83 198 83-198 83ZM12 190l198-83 198 83-198 83Z" />
            </svg>
          </div>}
          <div className="portal-auth-body">
            {gate && <span aria-hidden="true" className="portal-auth-status-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>}
            {session.status === 'signed-out' ? <SignInForm locale={locale} auth={auth} notice={session.notice} /> : (
              <>
                <h1 id="portal-auth-title" className="portal-title">{title}</h1>
                {session.status !== 'authenticator' && 'notice' in session && session.notice && <p className="portal-error" role="alert">{copy[session.notice]}</p>}
              </>
            )}
            {session.status === 'checking' && <>
              <p role="status">{copy.checking}</p>
              <div className="portal-auth-progress" aria-hidden="true" />
            </>}
            {session.status === 'access-denied' && (
              <Button type="button" disabled={busy} onClick={() => void submitSignOut()}>{copy.signOut}</Button>
            )}
            {session.status === 'unavailable' && (
              <Button type="button" onClick={retry}>{copy.retry}</Button>
            )}
            {session.status === 'authenticator' && (
              <AuthenticatorForm locale={locale} busy={busy} notice={session.notice} recoveryAvailable={session.recoveryAvailable}
                onVerify={(code, recovery) => void submitAuthenticator(code, recovery)}
                onChangeMethod={clearAuthenticatorNotice} onBack={leaveAuthenticator} />
            )}
            {session.status === 'signed-in' && (
              <>
                <div className="wrap-anywhere">
                  <p className="font-semibold">{session.identity.name}</p>
                  <p>{session.identity.email}</p>
                </div>
                <Button type="button" disabled={busy} onClick={() => void submitSignOut(session.identity)}>
                  {busy ? copy.signingOut : copy.signOut}
                </Button>
              </>
            )}
          </div>
        </section>
      </main>
      <footer className="portal-auth-footer">© {new Date().getFullYear()} Laravel Portal Starter Kit</footer>
    </div>
  );
}
