import { createBrowserRouter, Navigate, useLocation, useSearchParams } from 'react-router';
import { AuthPage } from '../features/auth/auth-page';
import { Workspace } from '../features/workspace/workspace';

function SessionEntry({ page }: { page?: 'dashboard' | 'users' }) {
  const showWorkspace = page !== undefined;
  const [search] = useSearchParams();
  const location = useLocation();
  const locale = search.get('lang') === 'id' ? 'id' : 'en';
  const query = locale === 'id' ? '?lang=id' : '';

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
  { path: '/dashboard', element: <SessionEntry key="dashboard" page="dashboard" /> },
  { path: '/admin/users', element: <SessionEntry key="users" page="users" /> },
]);
