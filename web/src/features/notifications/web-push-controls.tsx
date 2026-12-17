import { useEffect, useRef, useState } from 'react';
import { BellIcon, BellOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { csrfHeaders } from '@/lib/api/csrf';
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

async function readConfiguration(signal: AbortSignal, supported: boolean) {
  let registration = supported ? await registeredWorker() : undefined;
  if (registration && !registration.active && (registration.installing || registration.waiting)) {
    registration = await waitForActiveWorker(registration, signal);
  }
  const subscription = await registration?.pushManager.getSubscription();
  const endpoint_hash = subscription ? await endpointHash(subscription.endpoint) : undefined;
  signal.throwIfAborted();
  const { response, data } = await api.GET('/api/v1/push/config', { signal, params: { query: { endpoint_hash } } });
  if (!response.ok) throw new ApiHttpError(response.status);
  if (!data) throw new InvalidApiResponse();
  return data.data;
}

async function waitForActiveWorker(registration: ServiceWorkerRegistration, signal?: AbortSignal) {
  if (registration.active) return registration;
  signal?.throwIfAborted();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const active = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        onAbort = () => reject(signal?.reason);
        signal?.addEventListener('abort', onAbort, { once: true });
      }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Push worker unavailable')), 7000); }),
    ]);
    if (active.scope !== registration.scope) throw new Error('Unexpected worker scope');
    return active;
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
  }
}

export type WebPushConfiguration = Awaited<ReturnType<typeof readConfiguration>>;

export function WebPushControls({ accountId, locale, configuration, setConfiguration }: {
  accountId: number;
  locale: Locale;
  configuration?: WebPushConfiguration;
  setConfiguration: (value: WebPushConfiguration | undefined) => void;
}) {
  const copy = notificationsCopy[locale];
  const supported = typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator
    && 'PushManager' in window && 'Notification' in window && Boolean(window.crypto?.subtle);
  const [failure, setFailure] = useState<'read' | 'enable'>();
  const [denied, setDenied] = useState(supported && Notification.permission === 'denied');
  const [busy, setBusy] = useState(false);
  const update = useRef<AbortController>(null);
  const read = useRef<AbortController>(null);
  const [retry, setRetry] = useState(0);
  const [checkedRetry, setCheckedRetry] = useState<number>();
  const ios = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  useEffect(() => {
    const controller = new AbortController();
    read.current = controller;
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void readConfiguration(controller.signal, supported).then((config) => {
        if (!controller.signal.aborted) {
          setConfiguration(config);
          setFailure(undefined);
          setCheckedRetry(retry);
        }
      }).catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof ApiHttpError && [401, 403].includes(reason.status)) setConfiguration(undefined);
        setFailure('read');
        setCheckedRetry(retry);
      });
    });
    return () => controller.abort();
  }, [supported, retry, setConfiguration]);

  useEffect(() => () => update.current?.abort(), []);

  async function enable() {
    if (!configuration || configuration.registered || update.current) return;
    const controller = new AbortController();
    update.current = controller;
    read.current?.abort();
    setBusy(true);
    setFailure(undefined);
    let createdSubscription: PushSubscription | undefined;
    try {
      if (!configuration.enabled || !configuration.public_key) return;
      // Call directly in the click handler before any network await; Safari requires a user gesture.
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (controller.signal.aborted || permission !== 'granted') {
        if (!controller.signal.aborted) setDenied(permission === 'denied');
        return;
      }
      const scope = currentScope();
      const worker = await waitForActiveWorker(await navigator.serviceWorker.register(
        `${scope}sw.js`, { scope, updateViaCache: 'none' },
      ), controller.signal);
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
      const header = { ...await csrfHeaders(controller.signal), 'X-Expected-Account': String(accountId) };
      const { response } = await api.POST('/api/v1/push/subscriptions', {
        body: { endpoint: subscription.endpoint, expirationTime: browser.expirationTime, keys: { p256dh, auth } },
        params: { header }, signal: controller.signal,
      });
      if (response.status !== 204) throw new ApiHttpError(response.status);
      createdSubscription = undefined;
      if (!controller.signal.aborted) setConfiguration({ ...configuration, registered: true });
    } catch (reason: unknown) {
      // The server may have saved the endpoint before an abort or lost response.
      // Only retire a newly created subscription when the server definitely refused it.
      if (createdSubscription && reason instanceof ApiHttpError && reason.status >= 400 && reason.status < 500) {
        await createdSubscription.unsubscribe().catch(() => false);
      }
      if (!controller.signal.aborted) {
        if (reason instanceof ApiHttpError && [401, 403].includes(reason.status)) setConfiguration(undefined);
        setFailure('enable');
      }
    } finally {
      if (update.current === controller) update.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (checkedRetry !== retry || configuration?.enabled === false || configuration?.registered || (!configuration && !failure)) return null;

  const canEnable = supported && !denied && failure !== 'read' && configuration?.enabled && Boolean(configuration.public_key);
  const status = failure === 'read' ? copy.pushReadFailed
    : !supported ? copy.pushUnsupported
      : denied ? copy.pushDenied
        : failure === 'enable' ? copy.pushFailed : copy.push;
  const description = failure === 'read' || (failure === 'enable' && !denied) ? undefined
    : !supported ? ios ? copy.pushIosHint : undefined
      : denied ? copy.pushDeniedHint
        : copy.pushOff;
  const Icon = !supported || denied ? BellOffIcon : BellIcon;

  return <section className="web-push-controls" aria-label={copy.push}>
    <span className="portal-notification-icon" aria-hidden="true"><Icon size={16} /></span>
    <div role="status">
      <strong>{status}</strong>
      {description && <p>{description}</p>}
    </div>
    {canEnable &&
      <Button className="web-push-action" variant="secondary" disabled={busy} aria-busy={busy} onClick={() => void enable()}>
        <span className="web-push-action-label">
          <span aria-hidden="true">{copy.enabling}</span>
          <span>{busy ? copy.enabling : failure === 'enable' ? copy.retry : copy.enable}</span>
        </span>
      </Button>}
    {(failure === 'read' || (failure === 'enable' && !configuration)) &&
      <Button className="web-push-action" variant="ghost" onClick={() => { setFailure(undefined); setRetry((value) => value + 1); }}>
        {copy.retry}
      </Button>}
  </section>;
}
