import { ErrorLayout } from '@/layouts/error-layout';
import { Outlet } from '@tanstack/react-router';
import { PortalLink, PortalRedirect, usePortalLocation, usePortalSearchParams } from '@/lib/portal-routing';
import { RegistrationPage } from '@/features/auth/pages/registration-page';
import { AuthPage, AuthScreen, PasswordRecoveryPage, useAuthSession, type AuthSession } from '../features/auth';
import { TeamInvitationPage } from '../features/invitations/pages/team-invitation-page';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { hasAccountEmailLink } from '@/features/account/api/account-email';
import { errorPagesCopy } from '@/locales/error-pages';
import { Button } from '@/components/ui/button';
import { ArrowLeftIcon, RefreshCwIcon } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { workspacePaths } from './portal-paths';
import { Workspace } from './portal-workspace';

const GuestSessionContext = createContext<AuthSession | null>(null);

// Keep the guest session check alive across recovery routes. A path transition
// still rechecks the server, but a verified guest does not flash the startup gate.
export function GuestSessionLayout() {
  const { pathname, state } = usePortalLocation();
  const notice = pathname === workspacePaths.login ? state?.notice : undefined;
  const signedOutNotice = notice === 'expired' || notice === 'passwordChanged' || notice === 'authenticatorEnabled' ? notice : undefined;
  const auth = useAuthSession(signedOutNotice, pathname);
  return <GuestSessionContext value={auth}><Outlet /></GuestSessionContext>;
}

function useEntryLocale(syncSignIn = false) {
  const [search, setSearch] = usePortalSearchParams();
  const { state } = usePortalLocation();
  const language = parseLocale(search.get('lang'));
  const preferred = useAuthLocale(undefined);
  const locale = language ?? preferred;
  const previous = useRef(preferred);
  useLayoutEffect(() => {
    const changed = previous.current !== preferred;
    previous.current = preferred;
    if (!syncSignIn || !changed || !language || language === preferred) return;
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', preferred);
      return params;
    }, { replace: true, state });
  }, [language, preferred, setSearch, state, syncSignIn]);
  const query = language ? `?lang=${language}` : '';

  function changeLocale(next: Locale) {
    rememberAuthLocale(next);
    if (!language) return;
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', next);
      return params;
    }, { replace: true, state });
  }

  return { locale, query, changeLocale };
}

export function LoginEntry() {
  const { locale, query, changeLocale } = useEntryLocale(!hasAccountEmailLink());
  const auth = useContext(GuestSessionContext);
  if (!auth) throw new Error('Sign-in requires its guest session route');
  const destination = hasAccountEmailLink() ? workspacePaths.account : workspacePaths.dashboard;
  return <AuthScreen auth={auth} locale={locale} onChangeLocale={changeLocale}
    renderWorkspace={() => <PortalRedirect to={destination + query} replace />} />;
}

export function WorkspaceEntry() {
  const { locale, query, changeLocale } = useEntryLocale();
  return <AuthPage locale={locale} onChangeLocale={changeLocale}
    signedOutView={(notice) => <PortalRedirect to={workspacePaths.login + query} state={notice ? { notice } : null} replace />}
    renderWorkspace={(state) => <Workspace key={state.identity.id} {...state} locale={locale} />} />;
}

let initialTeamInvitationToken: string | undefined;

export function TeamInvitationEntry() {
  const [query, setQuery] = usePortalSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <TeamInvitationPage locale={locale} token={initialTeamInvitationToken} clearToken={() => { initialTeamInvitationToken = undefined; }}
    onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      if (parseLocale(query.get('lang'))) setQuery((current) => {
        const params = new URLSearchParams(current);
        params.set('lang', lang);
        return params;
      }, { replace: true });
    }} />;
}

export function UnavailablePage({ notFound = false }: { notFound?: boolean }) {
  const { locale, query, changeLocale } = useEntryLocale();
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind={notFound ? 'notFound' : 'disabled'}
    action={<PortalLink className="ui-button error-layout-action" replace to={workspacePaths.login + query}>
      <ArrowLeftIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].back}
    </PortalLink>} />;
}

export function RuntimeErrorPage() {
  const { locale, changeLocale } = useEntryLocale();
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind="runtime"
    action={<Button className="error-layout-action" onClick={() => window.location.reload()}>
      <RefreshCwIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].retry}
    </Button>} />;
}

export function PortalEntry() {
  const [query] = usePortalSearchParams();
  const language = parseLocale(query.get('lang'));
  return <PortalRedirect to={workspacePaths.login + (language ? `?lang=${language}` : '')} replace />;
}

export function seedTeamInvitationToken(token?: string) {
  initialTeamInvitationToken = token;
}

export function RegistrationEntry() {
  return authCapabilities().registration === true ? <RegistrationPage /> : <UnavailablePage />;
}

export function ForgotPasswordEntry() {
  return authCapabilities().password_recovery !== 'off'
    ? <PasswordRecoveryPage key="request" mode="request" /> : <UnavailablePage />;
}

export function ResetPasswordEntry() {
  return authCapabilities().password_recovery !== 'off'
    ? <PasswordRecoveryPage key="reset" mode="reset" /> : <UnavailablePage />;
}

export function OutsidePortalEntry() {
  const url = new URL(window.location.href);
  const explicitLanguage = parseLocale(url.searchParams.get('lang'));
  const locale = useAuthLocale(explicitLanguage);
  const back = workspacePaths.login + (explicitLanguage ? '?lang=' + explicitLanguage : '');
  function changeLocale(next: Locale) {
    if (explicitLanguage) {
      url.searchParams.set('lang', next);
      window.history.replaceState(window.history.state, '', url);
    }
    rememberAuthLocale(next);
  }
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind="notFound"
    action={<a className="ui-button error-layout-action" href={back}>
      <ArrowLeftIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].back}
    </a>} />;
}
