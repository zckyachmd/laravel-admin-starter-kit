// A worker script can change without abandoning the registration or its push
// subscription. Only update an existing Portal worker at the exact scope.
export async function upgradeExistingPushWorker(scope: string): Promise<void> {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  const scopeUrl = new URL(scope, window.location.origin);
  const workers = navigator.serviceWorker;
  const registration = await workers.getRegistration(scopeUrl.href);
  if (registration?.scope !== scopeUrl.href) return;

  const newest = registration.installing ?? registration.waiting ?? registration.active;
  // The old filename is used solely to identify a previously opted-in worker.
  if (newest?.scriptURL !== new URL('portal-push-sw.js', scopeUrl).href) return;

  await workers.register(new URL('sw.js', scopeUrl).href, { scope: scopeUrl.href });
}
