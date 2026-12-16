export async function registerAppWorker(scope: string): Promise<void> {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  const scopeUrl = new URL(scope, window.location.origin);
  const script = new URL('sw.js', scopeUrl).href;
  const workers = navigator.serviceWorker;
  const existing = await workers.getRegistration(scopeUrl.href);
  if (existing?.scope === scopeUrl.href) {
    const newest = existing.installing ?? existing.waiting ?? existing.active;
    const legacy = new URL('portal-push-sw.js', scopeUrl).href;
    // Preserve the old push registration, but never replace an unrelated worker.
    if (newest && newest.scriptURL !== script && newest.scriptURL !== legacy) return;
  }

  const registration = await workers.register(script, { scope: scopeUrl.href, updateViaCache: 'none' });
  registration.active?.postMessage('warm-offline-page');
}

export function clearOfflineResumeGuard(): void {
  try { window.sessionStorage.removeItem('starter:offline-auto-resume'); } catch { /* A restricted browser retains the manual fallback. */ }
}
