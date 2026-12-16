import { expect, test } from '@playwright/test';

test('serves an opt-in Portal push worker at its exact scope without auto-registering it', async ({ page, request, baseURL }) => {
  const segment = process.env.CROSS_APP_PORTAL_PREFIX ?? '';
  const prefix = segment ? `/${segment}` : '';
  const script = prefix + '/sw.js';
  await page.goto(prefix + '/login?lang=en');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);

  const response = await request.get(script);
  expect(response.headers()['content-type']).toContain('application/javascript');
  expect(response.headers()['cache-control']).toBe('no-cache');
  expect(await request.post(script).then((result) => result.status())).toBe(404);
  expect(await request.get(prefix + '/portal-push-sw.js').then((result) => result.status())).toBe(404);
  expect(await request.get((prefix ? '' : '/portal') + '/sw.js').then((result) => result.status())).toBe(404);

  const scope = await page.evaluate(async (workerUrl) => {
    const registration = await navigator.serviceWorker.register(workerUrl);
    await navigator.serviceWorker.ready;
    return registration.scope;
  }, script);
  expect(scope).toBe(baseURL + prefix + '/');

  const guestNavigation = await page.goto(prefix + '/dashboard?lang=en');
  expect(guestNavigation?.fromServiceWorker()).toBe(false);
  await expect(page).toHaveURL(baseURL + prefix + '/login?lang=en');
});
