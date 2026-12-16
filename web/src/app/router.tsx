import { ErrorLayout } from '@/layouts/error-layout';
import { createBrowserRouter, Link, Navigate, Outlet, useLocation, useOutletContext, useSearchParams } from 'react-router';
import { RegistrationPage } from '@/features/auth/pages/registration-page';
import { consumeRegistrationFragment } from '@/features/auth/api/registration-api';
import { AuthPage, AuthScreen, PasswordRecoveryPage, useAuthSession, type AuthSession } from '../features/auth';
import { consumeInvitationLocation } from '../features/invitations';
import { TeamInvitationPage } from '../features/invitations/pages/team-invitation-page';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { authCopy } from '@/locales/auth';
import { hasAccountEmailLink, consumeAccountEmailFragment } from '@/features/account/api/account-email';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { errorPagesCopy } from '@/locales/error-pages';
import { Button } from '@/components/ui/button';
import { ArrowLeftIcon, RefreshCwIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { configurePortalPaths, workspacePaths } from './portal-paths';
import { Workspace } from './portal-workspace';
import { RouteChrome } from './route-chrome';
import { createWorkspaceRoutes } from './workspace-routes';

// Keep the guest session check alive across recovery routes. A path transition
// still rechecks the server, but a verified guest does not flash the startup gate.
function GuestSessionLayout() {
  const { pathname, state } = useLocation();
  const notice = pathname === workspacePaths.login ? state?.notice : undefined;
  const signedOutNotice = notice === 'expired' || notice === 'passwordChanged' || notice === 'authenticatorEnabled' ? notice : undefined;
  const auth = useAuthSession(signedOutNotice, pathname);
  return <Outlet context={auth} />;
}

function useEntryLocale(syncSignIn = false) {
  const [search, setSearch] = useSearchParams();
  const { state } = useLocation();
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

function LoginEntry() {
  const { locale, query, changeLocale } = useEntryLocale(!hasAccountEmailLink());
  const auth = useOutletContext<AuthSession>();
  const destination = hasAccountEmailLink() ? workspacePaths.account : workspacePaths.dashboard;
  return <AuthScreen auth={auth} locale={locale} onChangeLocale={changeLocale}
    renderWorkspace={() => <Navigate to={destination + query} replace />} />;
}

function WorkspaceEntry() {
  const { locale, query, changeLocale } = useEntryLocale();
  return <AuthPage locale={locale} onChangeLocale={changeLocale}
    signedOutView={(notice) => <Navigate to={workspacePaths.login + query} state={notice ? { notice } : null} replace />}
    renderWorkspace={(state) => <Workspace key={state.identity.id} {...state} locale={locale} />} />;
}

let initialTeamInvitationToken: string | undefined;

function TeamInvitationEntry() {
  const [query, setQuery] = useSearchParams();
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

function UnavailablePage({ notFound = false }: { notFound?: boolean }) {
  const { locale, query, changeLocale } = useEntryLocale();
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind={notFound ? 'notFound' : 'disabled'}
    action={<Link className="ui-button error-layout-action" replace to={workspacePaths.login + query}>
      <ArrowLeftIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].back}
    </Link>} />;
}

function RuntimeErrorPage() {
  const { locale, changeLocale } = useEntryLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <ErrorLayout locale={locale} onChangeLocale={changeLocale} kind="runtime"
    action={<Button className="error-layout-action" onClick={() => window.location.reload()}>
      <RefreshCwIcon size={16} aria-hidden="true" />{errorPagesCopy[locale].retry}
    </Button>} />;
}

function PortalEntry() {
  const [query] = useSearchParams();
  const language = parseLocale(query.get('lang'));
  return <Navigate to={workspacePaths.login + (language ? `?lang=${language}` : '')} replace />;
}

export function createPortalRouter() {
  const capabilities = authCapabilities();
  configurePortalPaths(capabilities.portal_prefix);
  consumeAccountEmailFragment(workspacePaths.account);
  consumeRegistrationFragment(workspacePaths.login);
  // Strip recovery and invitation material before the router retains its initial location.
  initialTeamInvitationToken = consumeInvitationLocation(window.location, window.history, workspacePaths.teamInvitation);
  if (capabilities.password_recovery === 'off' && window.location.pathname === workspacePaths.resetPassword && window.location.hash) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }

  const signInTitle = { title: (locale: Locale) => authCopy[locale].signIn };

  return createBrowserRouter([
    { element: <RouteChrome />, errorElement: <RuntimeErrorPage />, children: [
      { path: '/', element: <PortalEntry />, handle: signInTitle },
      { path: workspacePaths.teamInvitation, element: <TeamInvitationEntry />,
        handle: { title: (locale: Locale) => teamInvitationCopy[locale].title } },
      { element: <GuestSessionLayout />, children: [
        { path: workspacePaths.register, element: capabilities.registration === true ? <RegistrationPage /> : <UnavailablePage />,
          handle: { title: (locale: Locale) => locale === 'id' ? 'Daftar' : 'Create account' } },
        { path: workspacePaths.login, element: <LoginEntry />, handle: signInTitle },
        { path: workspacePaths.forgotPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="request" mode="request" /> : <UnavailablePage />,
          handle: { title: (locale: Locale) => locale === 'id' ? 'Lupa Kata Sandi' : 'Forgot Password' } },
        { path: workspacePaths.resetPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="reset" mode="reset" /> : <UnavailablePage />,
          handle: { title: (locale: Locale) => locale === 'id' ? 'Atur Ulang Kata Sandi' : 'Reset Password' } },
      ] },
      { element: <WorkspaceEntry />, children: createWorkspaceRoutes() },
      { path: '*', element: <UnavailablePage notFound />, handle: { title: (locale: Locale) => errorPagesCopy[locale].notFound.title } },
    ] },
  ]);
}
