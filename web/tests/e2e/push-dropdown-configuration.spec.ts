import { expect, test } from '@playwright/test';

test('rechecks stale device status before offering Enable on reopen', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  let registered = false;
  let delay: Promise<void> | undefined;
  let release: (() => void) | undefined;

  await page.route('**/api/v1/push/config*', async (route) => {
    await delay;
    await route.fulfill({ json: { data: { enabled: true, public_key: 'synthetic-key', registered } } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  const controls = page.getByRole('region', { name: 'Device notifications' });
  const enable = controls.getByRole('button', { name: 'Enable', exact: true });
  await bell.click();
  await expect(enable).toBeEnabled();
  await bell.click();
  await expect(controls).toHaveCount(0);

  registered = true;
  delay = new Promise<void>((resolve) => { release = resolve; });
  try {
    const pending = page.waitForRequest('**/api/v1/push/config*');
    await bell.click();
    await pending;
    await expect(enable).toHaveCount(0);
    const read = page.waitForResponse('**/api/v1/push/config*');
    release?.();
    await read;
    await expect(controls).toHaveCount(0);
  } finally {
    release?.();
  }
});
