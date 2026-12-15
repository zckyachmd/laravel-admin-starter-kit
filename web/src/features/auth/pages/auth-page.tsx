import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import { alternativeLocale, localeNames, type Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { AuthenticatorForm } from '../components/authenticator-form';
import { SignInForm } from '../components/sign-in-form';
import { workspacePaths } from '../../../app/portal-paths';
import { useAuthSession, type SignedOutNotice } from '../hooks/use-auth-session';

const buttonClass = 'portal-button';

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
            {session.status === 'signed-out' ? <SignInForm locale={locale} auth={auth} notice={session.notice} /> : (
              <>
                <h1 id="portal-auth-title" className="portal-title">{session.status === 'authenticator' ? copy.authenticator : copy.session}</h1>
                {session.status !== 'authenticator' && 'notice' in session && session.notice && <p className="portal-error" role="alert">{copy[session.notice]}</p>}
              </>
            )}
            {session.status === 'checking' && <p role="status">{copy.checking}</p>}
            {session.status === 'access-denied' && (
              <Button type="button" disabled={busy} onClick={() => void submitSignOut()}>{copy.signOut}</Button>
            )}
            {session.status === 'unavailable' && (
              <button className={buttonClass} type="button" onClick={retry}>{copy.retry}</button>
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
