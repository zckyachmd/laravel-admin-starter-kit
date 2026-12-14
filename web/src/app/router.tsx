import { createBrowserRouter, Navigate, useLocation, useMatch, useSearchParams } from 'react-router';
import { AuthPage } from '../features/auth/auth-page';
import { Workspace } from '../features/workspace/workspace';

function SessionEntry({ showWorkspace = false }: { showWorkspace?: boolean }) {
  const isUsers = useMatch('/admin/users');
  const isDiagnostics = useMatch('/admin/diagnostics');
  const page = isDiagnostics ? 'diagnostics' : isUsers ? 'users' : 'dashboard';
  const [search] = useSearchParams();
  const location = useLocation();
  const language = search.get('lang');
  const locale = language === 'id' ? 'id' : 'en';
  const query = language === 'id' || language === 'en' ? `?lang=${language}` : '';

  const notice = location.state?.notice;
  const signedOutNotice = !showWorkspace && (notice === 'expired' || notice === 'passwordChanged') ? notice : undefined;

  return <AuthPage locale={locale} signedOutNotice={signedOutNotice}
    signedOutView={showWorkspace ? (notice) => <Navigate to={'/' + query} state={notice ? { notice } : null} replace /> : undefined}
    renderWorkspace={(state) => showWorkspace
    ? <Workspace {...state} locale={locale} page={page} />
    : <Navigate to={'/dashboard' + query} replace />} />;
}

export const router = createBrowserRouter([
  { path: '/', element: <SessionEntry key="entry" /> },
  {
    element: <SessionEntry key="workspace" showWorkspace />,
    children: [
      { path: '/dashboard', element: null },
      { path: '/admin/users', element: null },
      { path: '/admin/diagnostics', element: null },
    ],
  },
]);
