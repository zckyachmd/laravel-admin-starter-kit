import { ResendRegistration } from '../components/resend-registration';
import { RegistrationVerification } from '../components/registration-verification';
import { pendingRegistrationConfirmation, clearRegistrationConfirmation } from '../api/registration-api';
import { AuthFooter } from '../components/auth-footer';
import { AppLoadingScreen } from '@/components/app-loading-screen';
import { AuthHeader } from '../components/auth-header';
import { ConnectionStatusScreen } from '@/features/health/connection-status-screen';
import { Button } from '@/components/ui/button';
import { AccessRequestPanel } from '@/features/access-requests/components/access-request-panel';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SparklesIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { Locale } from '@/locales';
import { authCopy, authWelcomeCopy } from '@/locales/auth';
import { AuthenticatorForm } from '../components/authenticator-form';
import { SignInForm } from '../components/sign-in-form';
import { useAuthSession, type SignedOutNotice } from '../hooks/use-auth-session';

type Workspace = NonNullable<ReturnType<typeof useAuthSession>['workspace']>;

export type AuthSession = ReturnType<typeof useAuthSession>;

type AuthPageProps = {
  locale?: Locale;
  onChangeLocale: (locale: Locale) => void;
  renderWorkspace: (state: Workspace) => ReactNode;
  signedOutView?: (notice?: SignedOutNotice) => ReactNode;
};

export function AuthPage(props: AuthPageProps) {
  const auth = useAuthSession(undefined, undefined, true);
  return <AuthScreen {...props} auth={auth} />;
}

export function AuthScreen({ locale = 'en', onChangeLocale, renderWorkspace, signedOutView, auth }: AuthPageProps & { auth: AuthSession }) {
  const copy = authCopy[locale];
  const { session, workspace, busy, submitAuthenticator, submitSignOut,
    retry, clearAuthenticatorNotice, leaveAuthenticator } = auth;
  const [verificationClosed, closeVerification] = useState(false);
  const welcomed = useRef(false);
  const welcomeName = session.status === 'signed-in' && session.interactiveSignIn
    ? session.identity.name.trim().split(/\s+/u)[0] ?? '' : undefined;
  useEffect(() => {
    if (welcomeName === undefined) { welcomed.current = false; return; }
    if (welcomed.current) return;
    welcomed.current = true;
    const { title, description } = authWelcomeCopy[locale];
    toast(title(welcomeName), {
      id: 'interactive-sign-in-welcome',
      description,
      icon: <SparklesIcon aria-hidden="true" className="text-primary" />,
    });
  }, [locale, welcomeName]);

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled' ? session.notice : undefined,
  );

  if (!verificationClosed && pendingRegistrationConfirmation() && ['signed-in', 'access-denied'].includes(session.status)) {
    return <RegistrationVerification locale={locale} onChangeLocale={onChangeLocale} onContinue={() => {
      clearRegistrationConfirmation();
      closeVerification(true);
    }} />;
  }
  if (workspace) return renderWorkspace(workspace);

  if (session.status === 'checking') return <AppLoadingScreen locale={locale} />;

  if (session.status === 'offline' || session.status === 'unavailable') {
    return <ConnectionStatusScreen locale={locale} onChangeLocale={onChangeLocale} retry={retry}
      offline={session.status === 'offline'} checkedOffline={auth.checkedOffline} checking={auth.rechecking} />;
  }

  const gate = session.status === 'access-denied';
  const title = gate ? copy.accessDeniedTitle : copy.session;

  return (
    <div className={gate ? 'auth auth--design auth--gate' : 'auth auth--design'} lang={locale}>
      <a className="auth-skip" href="#auth-content">{copy.skip}</a>
      <AuthHeader locale={locale} onChangeLocale={onChangeLocale} disabled={busy} />
      <main className="auth-content" id="auth-content" tabIndex={-1}>
        <section className="auth-card" aria-labelledby="auth-title">
          {!gate && <div className="auth-intro" aria-hidden="true">
            <p className="auth-eyebrow">{copy.workspace}</p>
            <p className="auth-welcome">{copy.welcome}</p>
            <p className="auth-intro-note">{copy.introNote}</p>
            <svg className="auth-motif" viewBox="0 0 420 292" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 103 210 20l198 83-198 83ZM12 132l198-83 198 83-198 83ZM12 161l198-83 198 83-198 83ZM12 190l198-83 198 83-198 83Z" />
            </svg>
          </div>}
          <div className="auth-body">
            {gate && <span aria-hidden="true" className="auth-status-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z" />
                <path d="M9 12h6" />
              </svg>
            </span>}
            {session.status === 'signed-out' ? <SignInForm locale={locale} auth={auth} notice={session.notice} /> : session.status !== 'authenticator' && (
              <>
                <h1 id="auth-title" className="ui-title">{title}</h1>
                {gate && <p className="ui-muted">{copy.accessDeniedDescription}</p>}
              </>
            )}
            {session.status === 'access-denied' && (
              <>
                <ResendRegistration locale={locale}>
                  <AccessRequestPanel locale={locale} disabled={busy} recheckAccess={retry} />
                </ResendRegistration>
                <Button type="button" variant="secondary" className="mt-3" disabled={busy}
                  onClick={() => void submitSignOut()}>{copy.signOut}</Button>
              </>
            )}
            {session.status === 'authenticator' && (
              <AuthenticatorForm locale={locale} busy={busy} notice={session.notice} recoveryAvailable={session.recoveryAvailable}
                onVerify={(code, recovery) => void submitAuthenticator(code, recovery)}
                onChangeMethod={clearAuthenticatorNotice} onBack={leaveAuthenticator} />
            )}
          </div>
        </section>
      </main>
      <AuthFooter locale={locale} />
    </div>
  );
}
