import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { authCapabilities, loadAuthCapabilities } from '@/lib/api/auth-capabilities';
import { readAuthLocale } from '@/locales/auth-language';
import { startupCopy } from '@/locales/startup';
import { connectivityCopy } from '@/locales/connectivity';
import { PortalLoadingScreen } from '@/components/portal-loading-screen';
import './styles/app.css';
import { observeDialogViewport } from '@/components/ui/dialog-viewport';
import '@/components/ui/dialog.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
const client = createRoot(root);
const locale = readAuthLocale(new URLSearchParams(window.location.search).get('lang'));
const copy = startupCopy[locale];

function trackFirstView(container: HTMLElement) {
  container.dataset.portalBoot = 'loading';
  const observer = new MutationObserver(() => {
    // Automatic redirects can briefly leave the root without a main view.
    if (!container.querySelector('main:not(.portal-access-loading)')) return;
    observer.disconnect();

    const bar = getComputedStyle(container, '::before');
    if (Number(bar.opacity) === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      container.dataset.portalBoot = 'ready';
      return;
    }
    container.style.setProperty('--portal-boot-from', bar.transform);
    container.dataset.portalBoot = 'finishing';
    function finish(event?: AnimationEvent) {
      if (event && (event.target !== container || event.animationName !== 'portal-boot-finish')) return;
      clearTimeout(finishingFallback);
      container.removeEventListener('animationend', finish);
      container.style.removeProperty('--portal-boot-from');
      container.dataset.portalBoot = 'ready';
    }
    // Keep content independent of animation events, including browser interruption.
    const finishingFallback = window.setTimeout(() => finish(), 300);
    container.addEventListener('animationend', finish);
  });
  observer.observe(container, { childList: true, subtree: true });
}

function resumeStartup() {
  if (root) void start(root);
}

function showStartupFailure(container: HTMLElement) {
  const offline = navigator.onLine === false;
  if (offline) window.addEventListener('online', resumeStartup, { once: true });
  client.render(<main className="p-6" lang={locale}>
    <p role="alert">{offline ? connectivityCopy[locale].offline : copy.unavailable}</p>
    <button className="mt-3 underline" type="button" onClick={() => void start(container)}>
      {offline ? connectivityCopy[locale].retry : copy.retry}
    </button>
  </main>);
}

async function start(container: HTMLElement) {
  window.removeEventListener('online', resumeStartup);
  if (navigator.onLine === false) {
    container.dataset.portalBoot = 'ready';
    showStartupFailure(container);
    return;
  }
  trackFirstView(container);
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
    showStartupFailure(container);
  }
}

// The external font is optional and must not block the document's first paint.
document.getElementById('portal-typeface')?.setAttribute('media', 'all');
observeDialogViewport();
void start(root);
