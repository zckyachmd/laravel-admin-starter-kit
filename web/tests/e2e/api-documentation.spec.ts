import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('Scalar renders the canonical contract without exposing a request client or making network calls', async ({ page, request, baseURL }) => {
  const traffic: string[] = [];
  const browserErrors: string[] = [];
  page.on('request', (entry) => traffic.push(entry.method() + ' ' + entry.url().slice(0, 300)));
  page.on('pageerror', (entry) => browserErrors.push(entry.message));
  await page.route('**/*', (route) => route.request().url().startsWith(baseURL + '/')
    ? route.continue() : route.abort());
  const response = await page.goto('/api/docs');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect(response?.headers()['content-security-policy']).toContain("connect-src 'none'");

  await expect(page.getByRole('heading', { name: 'Laravel Portal Starter Kit', exact: true })).toBeVisible();
  await expect(page.getByText('Record a sanitized client error for an authenticated portal session', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Test Request|Open Client|Ask AI/ })).toHaveCount(0);
  expect(browserErrors).toEqual([]);
  expect(traffic.sort()).toEqual(['GET ' + baseURL + '/api/docs', 'GET ' + baseURL + '/api/docs/scalar.js'].sort());
  expect(response?.headers()['set-cookie']).toBeUndefined();
  const source = await request.get('/api/docs/openapi.yaml');
  expect(source.status()).toBe(200);
  expect(source.headers()['content-type']).toContain('application/yaml');
  expect(await source.body()).toEqual(await readFile(new URL('../../../contracts/openapi/v1.yaml', import.meta.url)));
});
