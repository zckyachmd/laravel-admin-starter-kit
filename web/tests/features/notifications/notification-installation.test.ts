import { createHash } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { notificationEndpointHash } from '@/features/notifications/notification-installation';

afterEach(() => vi.unstubAllGlobals());

function browser({ secure = true, supported = true, lookup = vi.fn() } = {}) {
  vi.stubGlobal('isSecureContext', secure);
  vi.stubGlobal('window', supported ? { PushManager: class {} } : {});
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: lookup } });
  vi.stubGlobal('location', { origin: 'https://demo.example.test' });
  return lookup;
}

test('omits the endpoint for nonsecure or push-ineligible browsers without looking up a worker', async () => {
  for (const options of [{ secure: false }, { supported: false }]) {
    const lookup = browser(options);
    expect(await notificationEndpointHash('/')).toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
  }
});

test('hashes only a subscription from the matching service worker scope', async () => {
  const endpoint = 'https://push.example.test/private-token';
  const lookup = browser({ lookup: vi.fn().mockResolvedValue({
    scope: 'https://demo.example.test/workspace/',
    pushManager: { getSubscription: vi.fn().mockResolvedValue({ endpoint }) },
  }) });
  expect(await notificationEndpointHash('/workspace/')).toBe(createHash('sha256').update(endpoint).digest('hex'));
  expect(lookup).toHaveBeenCalledWith('https://demo.example.test/workspace/');
  expect(await notificationEndpointHash('/')).toBeUndefined();
});

test('distinguishes an empty subscription from an unavailable lookup', async () => {
  const getSubscription = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('unavailable'));
  browser({ lookup: vi.fn().mockResolvedValue({
    scope: 'https://demo.example.test/',
    pushManager: { getSubscription },
  }) });
  expect(await notificationEndpointHash('/')).toBeUndefined();
  await expect(notificationEndpointHash('/')).rejects.toThrow('unavailable');
});
