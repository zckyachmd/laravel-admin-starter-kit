import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { authCapabilities, loadAuthCapabilities } from '@/lib/api/auth-capabilities';
import { readAuthLocale } from '@/locales/auth-language';
import { startupCopy } from '@/locales/startup';
import { PortalLoadingScreen } from '@/components/portal-loading-screen';
import './styles/app.css';
import { observeDialogViewport } from '@/components/ui/dialog-viewport';
import '@/components/ui/dialog.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
const client = createRoot(root);
const locale = readAuthLocale(new URLSearchParams(window.location.search).get('lang'));
const copy = startupCopy[locale];

async function start() {
  client.render(<PortalLoadingScreen locale={locale} />);
  try {
    const [, { createPortalRouter }] = await Promise.all([loadAuthCapabilities(), import('./app/router')]);
    const segment = authCapabilities().portal_prefix;
    let manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!manifest) {
      manifest = document.createElement('link');
      manifest.rel = 'manifest';
      document.head.append(manifest);
    }
    manifest.href = `${segment ? '/' + segment : ''}/portal.webmanifest`;
    client.render(<StrictMode><RouterProvider router={createPortalRouter()} /></StrictMode>);
  } catch {
    client.render(<main className="p-6" lang={locale}>
      <p role="alert">{copy.unavailable}</p>
      <button className="mt-3 underline" type="button" onClick={() => void start()}>{copy.retry}</button>
    </main>);
  }
}

// The external font is optional and must not block the document's first paint.
document.getElementById('portal-typeface')?.setAttribute('media', 'all');
observeDialogViewport();
void start();
