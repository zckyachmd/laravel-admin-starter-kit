import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { HealthPage } from '../features/health/health-page';
import '../shared/styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

const router = createBrowserRouter([{ path: '/', element: <HealthPage /> }]);
createRoot(root).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
