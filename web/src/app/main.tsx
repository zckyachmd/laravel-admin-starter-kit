import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider, useSearchParams } from 'react-router';
import { AuthPage } from '../features/auth/auth-page';
import { Workspace } from '../features/workspace/workspace';
import '../shared/styles/app.css';

function SessionEntry({ showWorkspace }: { showWorkspace: boolean }) {
  const [search] = useSearchParams();
  const locale = search.get('lang') === 'id' ? 'id' : 'en';
  const query = locale === 'id' ? '?lang=id' : '';

  return <AuthPage locale={locale} signedOutView={showWorkspace ? <Navigate to={'/' + query} replace /> : undefined} renderWorkspace={(state) => showWorkspace
    ? <Workspace {...state} locale={locale} />
    : <Navigate to={'/dashboard' + query} replace />} />;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
const router = createBrowserRouter([
  { path: '/', element: <SessionEntry key="entry" showWorkspace={false} /> },
  { path: '/dashboard', element: <SessionEntry key="dashboard" showWorkspace /> },
]);
createRoot(root).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
