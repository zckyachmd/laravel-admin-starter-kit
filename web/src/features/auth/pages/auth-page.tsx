import { PortalLoadingScreen } from '@/components/portal-loading-screen';
import { AuthHeader } from '../components/auth-header';
import { AuthNotice } from '../components/auth-notice';
import { WifiOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AccessRequestPanel } from '@/features/access-requests/components/access-request-panel';
import type { ReactNode } from 'react';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { AuthenticatorForm } from '../components/authenticator-form';
import { SignInForm } from '../components/sign-in-form';
import { useAuthSession, type SignedOutNotice } from '../hooks/use-auth-session';

type Workspace = NonNullable<ReturnType<typeof useAuthSession>['workspace']>;

export type AuthSession = ReturnType<typeof useAuthSession>;

type AuthPageProps = {
  locale?: Locale;
  onChangeLocale: (locale: Locale) => void;
  renderWorkspace?: (state: Workspace) => ReactNode;
  signedOutView?: (notice?: SignedOutNotice) => ReactNode;
  signedOutNotice?: SignedOutNotice;
};

export function AuthPage(props: AuthPageProps) {
  const auth = useAuthSession(props.signedOutNotice, undefined, !!props.renderWorkspace);
  return <AuthScreen {...props} auth={auth} />;
}

export function AuthScreen({ locale = 'en', onChangeLocale, renderWorkspace, signedOutView, auth }: AuthPageProps & { auth: AuthSession }) {
  const copy = authCopy[locale];
  const { session, workspace, busy, submitAuthenticator, submitSignOut,
    retry, clearAuthenticatorNotice, leaveAuthenticator } = auth;

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled' ? session.notice : undefined,
  );

  if (renderWorkspace && workspace) return renderWorkspace(workspace);

  if (session.status === 'checking') return <PortalLoadingScreen locale={locale} />;

  const gate = session.status === 'offline' || session.status === 'unavailable' || session.status === 'access-denied';
  const title = session.status === 'offline' ? copy.offlineTitle
    : session.status === 'unavailable' ? copy.checkFailedTitle
    : session.status === 'access-denied' ? copy.accessDeniedTitle : copy.session;

  return (
    <div className={gate ? 'portal-auth portal-auth--design portal-auth--gate' : 'portal-auth portal-auth--design'} lang={locale}>
      <a className="portal-auth-skip" href="#portal-auth-content">{copy.skip}</a>
      <AuthHeader locale={locale} onChangeLocale={onChangeLocale} disabled={busy} />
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
              {session.status === 'offline' ? <WifiOffIcon size={20} /> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z" />
                {session.status === 'access-denied' ? <path d="M9 12h6" /> : <path d="m9 12 2 2 4-4" />}
              </svg>}
            </span>}
            {session.status === 'signed-out' ? <SignInForm locale={locale} auth={auth} notice={session.notice} /> : session.status !== 'authenticator' && (
              <>
                <h1 id="portal-auth-title" className="portal-title">{title}</h1>
                {session.status === 'offline' ? <p className="portal-muted">{copy.offlineDescription}</p>
                  : session.status === 'access-denied'
                  ? <p className="portal-muted">{copy.accessDeniedDescription}</p>
                  : 'notice' in session && session.notice && <AuthNotice tone={session.status === 'unavailable' ? 'warning' : 'destructive'}>{copy[session.notice]}</AuthNotice>}
              </>
            )}
            {session.status === 'access-denied' && (
              <>
                <AccessRequestPanel locale={locale} disabled={busy} recheckAccess={retry} />
                <Button type="button" variant="secondary" className="mt-3" disabled={busy}
                  onClick={() => void submitSignOut()}>{copy.signOut}</Button>
              </>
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
