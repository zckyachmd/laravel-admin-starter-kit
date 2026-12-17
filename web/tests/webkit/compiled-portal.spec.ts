import { expect, test } from '../cross-app-test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('loads the compiled sign-in shell and redirects a guest away from the launch page', async ({ page, request }) => {
  await page.goto('/dashboard?lang=en');
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.ok()).toBe(true);
  expect(manifest.headers()['content-type']).toContain('application/manifest+json');
  expect(await manifest.json()).toMatchObject({ id: './', scope: './', start_url: './dashboard' });
});
