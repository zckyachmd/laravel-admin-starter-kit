import { createBrowserRouter, Navigate, useLocation, useMatch, useSearchParams } from 'react-router';
import { AuthPage, PasswordRecoveryPage } from '../features/auth';
import { InvitationPage, consumeInvitationLocation } from '../features/invitations';
import { parseLocale, type Locale } from '@/locales';
import { rememberAuthLocale, useAuthLocale } from '@/locales/auth-language';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { startupCopy } from '@/locales/startup';
import { workspacePaths } from './portal-paths';
import { Workspace } from './portal-workspace';
import { RouteChrome } from './route-chrome';

function SessionEntry({ showWorkspace = false }: { showWorkspace?: boolean }) {
  const isUsers = useMatch(workspacePaths.users);
  const isDiagnostics = useMatch(workspacePaths.diagnostics);
  const isSettings = useMatch(workspacePaths.settings);
  const page = isSettings ? 'settings' : isDiagnostics ? 'diagnostics' : isUsers ? 'users' : 'dashboard';
  const [search, setSearch] = useSearchParams();
  const location = useLocation();
  const language = parseLocale(search.get('lang'));
  const locale = useAuthLocale(language);
  const query = language ? `?lang=${language}` : '';

  const notice = location.state?.notice;
  const signedOutNotice = !showWorkspace && (notice === 'expired' || notice === 'passwordChanged' || notice === 'authenticatorEnabled') ? notice : undefined;

  const changeLocale = (next: Locale) => {
    rememberAuthLocale(next);
    setSearch((current) => {
      const params = new URLSearchParams(current);
      params.set('lang', next);
      return params;
    }, { replace: true, state: location.state });
  };

  return <AuthPage locale={locale} onChangeLocale={changeLocale} signedOutNotice={signedOutNotice}
    signedOutView={showWorkspace ? (notice) => <Navigate to={workspacePaths.login + query} state={notice ? { notice } : null} replace /> : undefined}
    renderWorkspace={(state) => showWorkspace
    ? <Workspace key={state.identity.id} {...state} locale={locale} page={page} />
    : <Navigate to={workspacePaths.dashboard + query} replace />} />;
}

// Strip invitation material before React Router can retain the original location.
let initialInvitationToken = consumeInvitationLocation(window.location, window.history);

function InvitationEntry() {
  const [query, setQuery] = useSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <InvitationPage locale={locale} token={initialInvitationToken}
    clearToken={() => { initialInvitationToken = undefined; }} onChangeLocale={(lang) => {
      rememberAuthLocale(lang);
      setQuery({ lang }, { replace: true });
    }} />;
}

function UnavailablePage() {
  const [query] = useSearchParams();
  const locale = useAuthLocale(query.get('lang'));
  return <main className="p-6" lang={locale}><h1>{startupCopy[locale].pageUnavailable}</h1></main>;
}

const capabilities = authCapabilities();
if (capabilities.password_recovery === 'off' && window.location.pathname === workspacePaths.resetPassword && window.location.hash) {
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
}

function PortalEntry() {
  const [query] = useSearchParams();
  const language = parseLocale(query.get('lang'));
  return <Navigate to={workspacePaths.login + (language ? `?lang=${language}` : '')} replace />;
}

export const router = createBrowserRouter([
  { element: <RouteChrome />, children: [
    { path: '/', element: <PortalEntry /> },
    { path: workspacePaths.invitation, element: capabilities.member_invitation ? <InvitationEntry /> : <UnavailablePage /> },
    { path: workspacePaths.login, element: <SessionEntry key="entry" /> },
    { path: workspacePaths.forgotPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="request" mode="request" /> : <UnavailablePage /> },
    { path: workspacePaths.resetPassword, element: capabilities.password_recovery !== 'off' ? <PasswordRecoveryPage key="reset" mode="reset" /> : <UnavailablePage /> },
    {
      element: <SessionEntry key="workspace" showWorkspace />,
      children: [
        { path: workspacePaths.dashboard, element: null },
        { path: workspacePaths.users, element: null },
        { path: workspacePaths.diagnostics, element: null },
        { path: workspacePaths.settings, element: null },
      ],
    },
    { path: '*', element: <UnavailablePage /> },
  ] },
]);
