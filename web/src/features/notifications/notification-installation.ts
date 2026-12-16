import { authCapabilities } from '@/lib/api/auth-capabilities';

function randomInstallationId() {
  // getRandomValues also works on HTTP dev origins that do not expose randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function browserInstallationId(): Promise<string> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('notification-installation', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('identity'); };
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('Notification installation storage is blocked'));
    open.onsuccess = () => {
      const db = open.result;
      // Read/write transactions serialize creation across tabs of the same origin.
      const transaction = db.transaction('identity', 'readwrite');
      const identity = transaction.objectStore('identity');
      const read = identity.get('id');
      let id: string;
      read.onsuccess = () => {
        id = read.result ?? randomInstallationId();
        if (read.result === undefined) identity.add(id, 'id');
      };
      transaction.oncomplete = () => { db.close(); resolve(id); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}

export async function notificationEndpointHash(scope: string): Promise<string | undefined> {
  if (!isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const scopeUrl = new URL(scope, location.origin).href;
  const registration = await navigator.serviceWorker.getRegistration(scopeUrl);
  if (registration?.scope !== scopeUrl) return;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function notificationInstallation() {
  const prefix = authCapabilities().portal_prefix;
  const [installation_id, endpoint_hash] = await Promise.all([
    browserInstallationId(),
    notificationEndpointHash(prefix ? `/${prefix}/` : '/'),
  ]);
  return { installation_id, ...(endpoint_hash === undefined ? {} : { endpoint_hash }) };
}
