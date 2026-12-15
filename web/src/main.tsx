import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { loadAuthCapabilities } from '@/lib/api/auth-capabilities';
import { readAuthLocale } from '@/locales/auth-language';
import { startupCopy } from '@/locales/startup';
import { PortalLoadingScreen } from '@/components/portal-loading-screen';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
const client = createRoot(root);
const locale = readAuthLocale(new URLSearchParams(window.location.search).get('lang'));
const copy = startupCopy[locale];

async function start() {
  client.render(<PortalLoadingScreen locale={locale} />);
  try {
    await loadAuthCapabilities();
    // The router builds paths from deployment configuration; load it after the public API responds.
    const { router } = await import('./app/router');
    client.render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  } catch {
    client.render(<main className="p-6" lang={locale}>
      <p role="alert">{copy.unavailable}</p>
      <button className="mt-3 underline" type="button" onClick={() => void start()}>{copy.retry}</button>
    </main>);
  }
}

void start();
