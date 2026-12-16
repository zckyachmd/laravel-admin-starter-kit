import { createBrowserRouter, Navigate, Outlet, useLocation, useMatch, useOutletContext, useSearchParams } from 'react-router';
import { AuthPage, AuthScreen, PasswordRecoveryPage, useAuthSession, type AuthSession } from '../features/auth';
import { InvitationPage, consumeInvitationLocation } from '../features/invitations';
import { TeamInvitationPage } from '../features/invitations/pages/team-invitation-page';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { startupCopy } from '@/locales/startup';
import { configurePortalPaths, workspacePaths } from './portal-paths';
import { Workspace } from './portal-workspace';
import { RouteChrome } from './route-chrome';

// Keep the guest session check alive across recovery routes. A path transition
// still rechecks the server, but a verified guest does not flash the startup gate.
function GuestSessionLayout() {
  const { pathname, state } = useLocation();
  const notice = pathname === workspacePaths.login ? state?.notice : undefined;
  const signedOutNotice = notice === 'expired' || notice === 'passwordChanged' || notice === 'authenticatorEnabled' ? notice : undefined;
  const auth = useAuthSession(signedOutNotice, pathname);
  return <Outlet context={auth} />;
}

function SessionEntry({ showWorkspace = false }: { showWorkspace?: boolean }) {
  const isActivity = useMatch(workspacePaths.activity);
  const isUsers = useMatch(workspacePaths.users);
  const isDiagnostics = useMatch(workspacePaths.diagnostics);
  const isSettings = useMatch(workspacePaths.settings);
  const isAccount = useMatch(workspacePaths.account);
  const isHelp = useMatch(workspacePaths.help);
  const page = isActivity ? 'activity' : isAccount ? 'account' : isHelp ? 'help' : isSettings ? 'settings' : isDiagnostics ? 'diagnostics' : isUsers ? 'users' : 'dashboard';
  const [search, setSearch] = useSearchParams();
  const location = useLocation();
  const language = parseLocale(search.get('lang'));
  const locale = useAuthLocale(language);
  const query = language ? `?lang=${language}` : '';

  const guestAuth = useOutletContext<AuthSession | null>();

  const changeLocale = (next: Locale) => {
    rememberAuthLocale(next);
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', next);
      return params;
    }, { replace: true, state: location.state });
  };

  if (!showWorkspace && guestAuth) {
    return <AuthScreen auth={guestAuth} locale={locale} onChangeLocale={changeLocale}
      renderWorkspace={() => <Navigate to={workspacePaths.dashboard + query} replace />} />;
  }

  return <AuthPage locale={locale} onChangeLocale={changeLocale}
    signedOutView={(notice) => <Navigate to={workspacePaths.login + query} state={notice ? { notice } : null} replace />}
    renderWorkspace={(state) => <Workspace key={state.identity.id} {...state} locale={locale} page={page} />} />;
}

let initialInvitationToken: string | undefined;
let initialTeamInvitationToken: string | undefined;

function InvitationEntry() {
  const [query, setQuery] = useSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <InvitationPage locale={locale} token={initialInvitationToken}
    clearToken={() => { initialInvitationToken = undefined; }} onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      setQuery({ lang }, { replace: true });
    }} />;
}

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
  // Strip recovery and invitation material before the router retains its initial location.
  initialInvitationToken = consumeInvitationLocation(window.location, window.history);
  initialTeamInvitationToken = consumeInvitationLocation(window.location, window.history, workspacePaths.teamInvitation);
  if (capabilities.password_recovery === 'off' && window.location.pathname === workspacePaths.resetPassword && window.location.hash) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }

  return createBrowserRouter([
    { element: <RouteChrome />, children: [
      { path: '/', element: <PortalEntry /> },
      { path: workspacePaths.teamInvitation, element: <TeamInvitationEntry /> },
      { path: workspacePaths.invitation, element: capabilities.member_invitation ? <InvitationEntry /> : <UnavailablePage /> },
      { element: <GuestSessionLayout />, children: [
        { path: workspacePaths.login, element: <SessionEntry key="entry" /> },
        { path: workspacePaths.forgotPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="request" mode="request" /> : <UnavailablePage /> },
        { path: workspacePaths.resetPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="reset" mode="reset" /> : <UnavailablePage /> },
      ] },
      {
        element: <SessionEntry key="workspace" showWorkspace />,
        children: [
          { path: workspacePaths.dashboard, element: null },
          { path: workspacePaths.users, element: null },
          { path: workspacePaths.activity, element: null },
          { path: workspacePaths.diagnostics, element: null },
          { path: workspacePaths.settings, element: null },
          { path: workspacePaths.account, element: null },
          { path: workspacePaths.help, element: null },
        ],
      },
      { path: '*', element: <UnavailablePage /> },
    ] },
  ]);
}
