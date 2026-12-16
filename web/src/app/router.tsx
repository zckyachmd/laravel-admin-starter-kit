import { createBrowserRouter, Link, Navigate, Outlet, useLocation, useOutletContext, useSearchParams } from 'react-router';
import { AuthPage, AuthScreen, PasswordRecoveryPage, useAuthSession, type AuthSession } from '../features/auth';
import { consumeInvitationLocation } from '../features/invitations';
import { TeamInvitationPage } from '../features/invitations/pages/team-invitation-page';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { authCopy } from '@/locales/auth';
import { accountEmailCopy } from '@/locales/account-email';
import { accountEmailLink, clearAccountEmailLink, consumeAccountEmailFragment } from '@/features/account/api/account-email';
import { teamInvitationCopy } from '@/locales/team-invitations';
import { startupCopy } from '@/locales/startup';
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

function useEntryLocale() {
  const [search, setSearch] = useSearchParams();
  const { state } = useLocation();
  const language = parseLocale(search.get('lang'));
  const locale = useAuthLocale(language);
  const query = language ? `?lang=${language}` : '';

  function changeLocale(next: Locale) {
    rememberAuthLocale(next);
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', next);
      return params;
    }, { replace: true, state });
  }

  return { locale, query, changeLocale };
}

function LoginEntry() {
  const { locale, query, changeLocale } = useEntryLocale();
  const auth = useOutletContext<AuthSession>();
  return <AuthScreen auth={auth} locale={locale} onChangeLocale={changeLocale}
    renderWorkspace={() => <Navigate to={workspacePaths.dashboard + query} replace />} />;
}

function WorkspaceEntry() {
  const { locale, query, changeLocale } = useEntryLocale();
  return <AuthPage locale={locale} onChangeLocale={changeLocale}
    signedOutView={(notice) => accountEmailLink().opened ? <main className="auth-content" lang={locale}>
      <section className="ui-panel mx-auto w-full max-w-xl space-y-4">
        <h1 className="ui-title">{accountEmailCopy[locale].confirm}</h1>
        <p>{accountEmailCopy[locale].reopen}</p>
        <Link className="ui-button-secondary inline-flex" replace to={workspacePaths.login + query}
          onClick={clearAccountEmailLink}>{accountEmailCopy[locale].signIn}</Link>
      </section>
    </main> : <Navigate to={workspacePaths.login + query} state={notice ? { notice } : null} replace />}
    renderWorkspace={(state) => <Workspace key={state.identity.id} {...state} locale={locale} />} />;
}

let initialTeamInvitationToken: string | undefined;

function TeamInvitationEntry() {
  const [query, setQuery] = useSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <TeamInvitationPage locale={locale} token={initialTeamInvitationToken} clearToken={() => { initialTeamInvitationToken = undefined; }}
    onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      setQuery({ lang }, { replace: true });
    }} />;
}

function UnavailablePage() {
  const [query] = useSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <main className="p-6" lang={locale}><h1>{startupCopy[locale].pageUnavailable}</h1></main>;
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
  // Strip recovery and invitation material before the router retains its initial location.
  initialTeamInvitationToken = consumeInvitationLocation(window.location, window.history, workspacePaths.teamInvitation);
  if (capabilities.password_recovery === 'off' && window.location.pathname === workspacePaths.resetPassword && window.location.hash) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }

  const signInTitle = { title: (locale: Locale) => authCopy[locale].signIn };

  return createBrowserRouter([
    { element: <RouteChrome />, children: [
      { path: '/', element: <PortalEntry />, handle: signInTitle },
      { path: workspacePaths.teamInvitation, element: <TeamInvitationEntry />,
        handle: { title: (locale: Locale) => teamInvitationCopy[locale].title } },
      { element: <GuestSessionLayout />, children: [
        { path: workspacePaths.login, element: <LoginEntry />, handle: signInTitle },
        { path: workspacePaths.forgotPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="request" mode="request" /> : <UnavailablePage />,
          handle: { title: (locale: Locale) => locale === 'id' ? 'Lupa Kata Sandi' : 'Forgot Password' } },
        { path: workspacePaths.resetPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="reset" mode="reset" /> : <UnavailablePage />,
          handle: { title: (locale: Locale) => locale === 'id' ? 'Atur Ulang Kata Sandi' : 'Reset Password' } },
      ] },
      { element: <WorkspaceEntry />, children: createWorkspaceRoutes() },
      { path: '*', element: <UnavailablePage /> },
    ] },
  ]);
}
