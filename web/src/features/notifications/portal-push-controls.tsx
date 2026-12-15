import { useEffect, useRef, useState } from 'react';
import { BellRingIcon, BellIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { csrfHeaders } from '@/features/auth';
import { authCapabilities } from '@/lib/api/auth-capabilities';
import { api } from '@/lib/api/client';
import { ApiHttpError, InvalidApiResponse } from '@/lib/api/errors';
import { notificationsCopy } from '@/locales/notifications';
import type { Locale } from '@/locales';

async function endpointHash(endpoint: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

function keyBytes(key: string) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

const currentScope = () => {
  const prefix = authCapabilities().portal_prefix;
  return prefix ? `/${prefix}/` : '/';
};

async function registeredWorker() {
  const scope = currentScope();
  const registration = await navigator.serviceWorker.getRegistration(scope);
  return registration?.scope === new URL(scope, location.origin).href ? registration : undefined;
}

async function readConfiguration(signal: AbortSignal) {
  const registration = await registeredWorker();
  const subscription = await registration?.pushManager.getSubscription();
  const endpoint_hash = subscription ? await endpointHash(subscription.endpoint) : undefined;
  signal.throwIfAborted();
  const { response, data } = await api.GET('/api/v1/push/config', { signal, params: { query: { endpoint_hash } } });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

async function waitForActiveWorker(registration: ServiceWorkerRegistration) {
  if (registration.active) return registration;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const active = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Push worker unavailable')), 7000); }),
    ]);
    if (active.scope !== registration.scope) throw new Error('Unexpected worker scope');
    return active;
  } finally {
    clearTimeout(timer);
  }
}

export function PortalPushControls({ locale }: { locale: Locale }) {
  const copy = notificationsCopy[locale];
  const supported = typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator
    && 'PushManager' in window && 'Notification' in window && Boolean(window.crypto?.subtle);
  const [configuration, setConfiguration] = useState<Awaited<ReturnType<typeof readConfiguration>>>();
  const [failed, setFailed] = useState(false);
  const [denied, setDenied] = useState(supported && Notification.permission === 'denied');
  const [busy, setBusy] = useState(false);
  const update = useRef<AbortController>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!supported) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readConfiguration(controller.signal).then((config) => {
        if (!controller.signal.aborted) setConfiguration(config);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    });
    return () => { controller.abort(); update.current?.abort(); };
  }, [supported, retry]);

  async function enable() {
    if (!configuration || configuration.registered || update.current) return;
    const controller = new AbortController();
    update.current = controller;
    setBusy(true);
    setFailed(false);
    let createdSubscription: PushSubscription | undefined;
    try {
      if (!configuration.enabled || !configuration.public_key) return;
      // Call directly in the click handler before any network await; Safari requires a user gesture.
      const permission = await Notification.requestPermission();
      if (controller.signal.aborted || permission !== 'granted') {
        if (!controller.signal.aborted) setDenied(permission === 'denied');
        return;
      }
      const scope = currentScope();
      const worker = await waitForActiveWorker(await navigator.serviceWorker.register(
        `${scope}portal-push-sw.js`, { scope },
      ));
      controller.signal.throwIfAborted();
      const applicationServerKey = keyBytes(configuration.public_key);
      let subscription = await worker.pushManager.getSubscription();
      const previousKey = subscription?.options.applicationServerKey;
      if (subscription && previousKey) {
        const previous = new Uint8Array(previousKey);
        if (previous.length !== applicationServerKey.length || previous.some((byte, index) => byte !== applicationServerKey[index])) {
          // The operator rotated VAPID. This previous key can no longer deliver for the Portal.
          if (!(await subscription.unsubscribe())) throw new Error('Previous push subscription could not be retired');
          subscription = null;
        }
      }
      controller.signal.throwIfAborted();
      if (!subscription) {
        subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
        createdSubscription = subscription;
      }
      const browser = subscription.toJSON();
      const p256dh = browser.keys?.p256dh;
      const auth = browser.keys?.auth;
      if (!p256dh || !auth) throw new InvalidApiResponse();
      const header = await csrfHeaders(controller.signal);
      const { response } = await api.POST('/api/v1/push/subscriptions', {
        body: { endpoint: subscription.endpoint, expirationTime: browser.expirationTime, keys: { p256dh, auth } },
        params: { header }, signal: controller.signal,
      });
      if (response.status !== 204) throw new ApiHttpError(response.status);
      createdSubscription = undefined;
      if (!controller.signal.aborted) setConfiguration({ ...configuration, registered: true });
    } catch {
      // Do not unsubscribe an existing browser endpoint: it may belong to a different signed-in account.
      if (createdSubscription) await createdSubscription.unsubscribe().catch(() => false);
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (update.current === controller) update.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const active = supported && !denied && configuration?.registered === true;
  const status = !supported ? copy.pushUnsupported : denied ? copy.pushDenied : failed ? copy.pushFailed
    : active ? copy.pushOn
    : !configuration ? copy.loading : configuration.enabled ? copy.pushOff : copy.pushUnavailable;

  const PushIcon = active ? BellRingIcon : BellIcon;
  return <section className="portal-push-controls" aria-label={copy.push}>
    <PushIcon size={16} aria-hidden="true" />
    <div>
      <strong>{copy.push}</strong>
      <p role="status">{status}</p>
      {active && <p>{copy.pushBrowserSettings}</p>}
      {supported && configuration?.enabled && !configuration.registered && !denied &&
        <Button variant="secondary" disabled={busy} onClick={() => void enable()}>{copy.enable}</Button>}
      {supported && failed && !configuration &&
        <Button variant="ghost" onClick={() => { setFailed(false); setRetry((value) => value + 1); }}>{copy.retry}</Button>}
    </div>
  </section>;
}
