import { ResendRegistration } from '../components/resend-registration';
import { RegistrationVerification } from '../components/registration-verification';
import { pendingRegistrationConfirmation, clearRegistrationConfirmation } from '../api/registration-api';
import { AuthLayout } from '../components/auth-layout';
import { useDocumentPresentation } from '@/lib/document-presentation';
import { AppLoadingScreen } from '@/components/app-loading-screen';
import { ConnectionStatusScreen } from '@/features/health/connection-status-screen';
import { Button } from '@/components/ui/button';
import { PendingInvitations } from '@/features/invitations/components/pending-invitations';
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

  const verifyingEmail = !verificationClosed && pendingRegistrationConfirmation() && ['signed-in', 'access-denied'].includes(session.status);
  const authTitle = verifyingEmail ? (locale === 'id' ? 'Verifikasi email' : 'Email verification')
    : session.status === 'signed-out' && !signedOutView ? copy.signIn
    : session.status === 'authenticator' ? copy.authenticator
    : session.status === 'access-denied' ? copy.accessDeniedTitle
    : undefined;
  useDocumentPresentation(authTitle, locale);

  if (signedOutView && session.status === 'signed-out') return signedOutView(
    session.notice === 'expired' || session.notice === 'passwordChanged' || session.notice === 'authenticatorEnabled' ? session.notice : undefined,
  );

  if (verifyingEmail) {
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
    <AuthLayout locale={locale} onChangeLocale={onChangeLocale} busy={busy} gate={gate}>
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
            {session.accountId && <PendingInvitations key={session.accountId} accountId={session.accountId} locale={locale}
              disabled={busy} recheckAccess={retry} />}
            <AccessRequestPanel locale={locale} disabled={busy} recheckAccess={retry} />
          </ResendRegistration>
          <Button type="button" variant="secondary" className="mt-3" disabled={busy || session.accountId === undefined}
            onClick={() => void submitSignOut()}>{copy.signOut}</Button>
        </>
      )}
      {session.status === 'authenticator' && (
        <AuthenticatorForm locale={locale} busy={busy} notice={session.notice} recoveryAvailable={session.recoveryAvailable} coolingDown={auth.coolingDown}
          onVerify={(code, recovery) => void submitAuthenticator(code, recovery)}
          onChangeMethod={clearAuthenticatorNotice} onBack={leaveAuthenticator} />
      )}
    </AuthLayout>
  );
}
