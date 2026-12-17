import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:19024';

test.skip(process.env.TEST_SCALAR_SANDBOX !== '1', 'Requires the separate loopback Scalar sandbox and local API');

test('runs the native health request without credentials or external traffic', async ({ page, request }) => {
  const requests: string[] = [];
  page.on('request', (entry) => requests.push(entry.url()));
  const docs = await page.goto(origin);
  expect(docs?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Local API sandbox', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /test request/i }).first().click();

  const pending = page.waitForResponse((response) => response.url() === origin + '/api/v1/health');
  await page.getByRole('button', { name: /send/i }).first().click();
  const health = await pending;
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ data: { status: 'ok' } });
  expect(await health.request().headerValue('cookie')).toBeNull();
  expect(requests.every((url) => url.startsWith(origin + '/'))).toBe(true);

  expect((await request.post(origin + '/api/v1/health')).status()).toBe(405);
  expect((await request.get(origin + '/api/v1/auth/session')).status()).toBe(404);
  expect((await request.get(origin + '/', { headers: { Forwarded: 'for=203.0.113.1' } })).status()).toBe(404);
});
