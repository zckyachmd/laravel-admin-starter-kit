import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

test('cold navigation renders the error view without replacing API or asset 404s', async ({ page }) => {
  const response = await page.goto(prefix + '/unregistered?lang=id');
  expect(response?.status()).toBe(404);
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('.error-layout').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.error-layout')).toHaveAttribute('lang', 'id');

  const api = await page.request.get('/api/v1/nonexistent-route', { headers: { Accept: 'application/json' } });
  expect(api.status()).toBe(404);
  expect(api.headers()['content-type']).toContain('application/json');
  const asset = await page.request.get('/portal-assets/missing.css', { headers: { Accept: 'text/html' } });
  expect(asset.status()).toBe(404);
  expect(await asset.text()).not.toContain('id="root"');
});

test('cold user detail honors the portal prefix and document status', async ({ page }) => {
  const requestDocument = (path: string) => page.request.get(path, {
    headers: { Accept: 'text/html' },
    maxRedirects: 0,
  });

  expect((await requestDocument(prefix + '/users/7')).status()).toBe(200);
  expect((await requestDocument(prefix + '/users/0')).status()).toBe(404);
  if (prefix) {
    const outside = await page.goto('/users/7?lang=id');
    expect(outside?.status()).toBe(404);
    await expect(page.locator('.error-layout').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/users\/7\?lang=id$/);
  }
});
