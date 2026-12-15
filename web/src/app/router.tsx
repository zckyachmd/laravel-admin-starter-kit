import { createBrowserRouter, Navigate, useLocation, useMatch, useSearchParams } from 'react-router';
import { AuthPage, PasswordRecoveryPage } from '../features/auth';
import { InvitationPage, consumeInvitationLocation } from '../features/invitations';
import { defaultLocale, parseLocale } from '@/locales';
import { workspacePaths } from './portal-paths';
import { Workspace } from './portal-workspace';

function SessionEntry({ showWorkspace = false }: { showWorkspace?: boolean }) {
  const isUsers = useMatch(workspacePaths.users);
  const isDiagnostics = useMatch(workspacePaths.diagnostics);
  const isSettings = useMatch(workspacePaths.settings);
  const page = isSettings ? 'settings' : isDiagnostics ? 'diagnostics' : isUsers ? 'users' : 'dashboard';
  const [search] = useSearchParams();
  const location = useLocation();
  const language = parseLocale(search.get('lang'));
  const locale = language ?? defaultLocale;
  const query = language ? `?lang=${language}` : '';

  const notice = location.state?.notice;
  const signedOutNotice = !showWorkspace && (notice === 'expired' || notice === 'passwordChanged' || notice === 'authenticatorEnabled') ? notice : undefined;

  return <AuthPage locale={locale} signedOutNotice={signedOutNotice}
    signedOutView={showWorkspace ? (notice) => <Navigate to={workspacePaths.login + query} state={notice ? { notice } : null} replace /> : undefined}
    renderWorkspace={(state) => showWorkspace
    ? <Workspace key={state.identity.id} {...state} locale={locale} page={page} />
    : <Navigate to={workspacePaths.dashboard + query} replace />} />;
}

// Strip invitation material before React Router can retain the original location.
let initialInvitationToken = consumeInvitationLocation(window.location, window.history);

function InvitationEntry() {
  const [query, setQuery] = useSearchParams();
  return <InvitationPage locale={parseLocale(query.get('lang')) ?? defaultLocale} token={initialInvitationToken}
    clearToken={() => { initialInvitationToken = undefined; }} onChangeLocale={(lang) => setQuery({ lang }, { replace: true })} />;
}

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to={workspacePaths.login} replace /> },
  { path: workspacePaths.invitation, element: <InvitationEntry /> },
  { path: workspacePaths.login, element: <SessionEntry key="entry" /> },
  { path: workspacePaths.forgotPassword, element: <PasswordRecoveryPage key="request" mode="request" /> },
  { path: workspacePaths.resetPassword, element: <PasswordRecoveryPage key="reset" mode="reset" /> },
  {
    element: <SessionEntry key="workspace" showWorkspace />,
    children: [
      { path: workspacePaths.dashboard, element: null },
      { path: workspacePaths.users, element: null },
      { path: workspacePaths.diagnostics, element: null },
      { path: workspacePaths.settings, element: null },
    ],
  },
]);
