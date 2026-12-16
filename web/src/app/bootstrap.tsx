import { upgradeExistingPushWorker } from '@/features/notifications/push-worker';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { authCapabilities, loadAuthCapabilities } from '@/lib/api/auth-capabilities';
import { readAuthLocale, rememberAuthLocale } from '@/locales/auth-language';
import { ConnectionStatusScreen } from '@/features/health/connection-status-screen';
import { canRetryConnection, connectionRetryDelay, connectionRetryDelays, retryAfterTime } from '@/lib/api/connection-retry';
import type { Locale } from '@/locales';
import { AppLoadingScreen } from '@/components/app-loading-screen';
import { prefersReducedMotion, restoreMotionPreference } from '@/lib/motion-preference';
import { observeDialogViewport } from '@/components/ui/dialog-viewport';

export function bootstrapApplication() {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing application root');
  const client = createRoot(root);
  let locale = readAuthLocale(new URLSearchParams(window.location.search).get('lang'));
  document.documentElement.lang = locale;

  function trackFirstView(container: HTMLElement) {
    container.dataset.portalBoot = 'loading';
    const observer = new MutationObserver(() => {
      // Automatic redirects can briefly leave the root without a main view.
      if (!container.querySelector('main:not(.portal-access-loading)')
        || container.querySelector('[data-workspace-route-pending]')) return;
      observer.disconnect();

      const bar = getComputedStyle(container, '::before');
      if (Number(bar.opacity) === 0 || prefersReducedMotion()) {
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

  let startupPending = false;
  let startupReady = false;
  type StartupFailure = 'offline' | 'unavailable' | 'reload';
  class StartupAssetError extends Error {}

  let startupScreen: StartupFailure | undefined;
  let startupRetry: ReturnType<typeof setTimeout> | undefined;
  let startupRetryAfter = 0;

  function showStartupFailure(screen: StartupFailure, checkedOffline = false) {
    startupScreen = screen;
    client.render(<ConnectionStatusScreen locale={locale} offline={screen === 'offline'} checkedOffline={checkedOffline} reloadRequired={screen === 'reload'}
      checking={startupPending} onChangeLocale={(next: Locale) => {
        locale = next;
        document.documentElement.lang = next;
        rememberAuthLocale(next);
        const url = new URL(window.location.href);
        url.searchParams.set('lang', next);
        window.history.replaceState(window.history.state, '', url);
        showStartupFailure(screen, checkedOffline);
      }} retry={() => {
        if (startupPending) return;
        if (screen === 'reload') { window.location.reload(); return; }
        if (!navigator.onLine) showStartupFailure('offline', true);
        else void start();
      }} />);
  }

  async function start(attempt = 0) {
    if (startupPending || startupReady || startupScreen === 'reload' || Date.now() < startupRetryAfter || !root) return;
    clearTimeout(startupRetry);
    if (!navigator.onLine) {
      showStartupFailure('offline');
      return;
    }
    startupPending = true;
    if (startupScreen) showStartupFailure(startupScreen);
    else client.render(<AppLoadingScreen locale={locale} />);
    try {
      const [, { createPortalRouter }] = await Promise.all([
        loadAuthCapabilities(),
        import('./router').catch((cause: unknown) => { throw new StartupAssetError('Application module unavailable', { cause }); }),
      ]);
      const segment = authCapabilities().portal_prefix;
      let manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
      if (!manifest) {
        manifest = document.createElement('link');
        manifest.rel = 'manifest';
        document.head.append(manifest);
      }
      const scope = segment ? `/${segment}/` : '/';
      manifest.href = `${scope}manifest.webmanifest`;
      // Upgrade opted-in workers without blocking application startup.
      void upgradeExistingPushWorker(scope).catch(() => {});
      const router = createPortalRouter();
      startupReady = true;
      window.removeEventListener('online', resumeStartup);
      client.render(<StrictMode><RouterProvider router={router} /></StrictMode>);
    } catch (error) {
      startupPending = false;
      if (error instanceof StartupAssetError) {
        showStartupFailure('reload');
        return;
      }
      showStartupFailure(navigator.onLine ? 'unavailable' : 'offline');
      startupRetryAfter = retryAfterTime(error);
      const delay = connectionRetryDelays[attempt];
      if (delay !== undefined && navigator.onLine && canRetryConnection(error)) {
        startupRetry = setTimeout(() => void start(attempt + 1), connectionRetryDelay(delay, startupRetryAfter));
      }
    } finally {
      startupPending = false;
    }
  }

  function resumeStartup() {
    if (startupScreen) void start();
  }

  // The external font is optional and must not block the document's first paint.
  document.getElementById('portal-typeface')?.setAttribute('media', 'all');
  restoreMotionPreference();
  observeDialogViewport();
  trackFirstView(root);
  window.addEventListener('online', resumeStartup);
  void start();
}
