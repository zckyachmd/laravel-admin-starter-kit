import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, locale = 'en') {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  if (locale === 'id') {
    await page.goto('/dashboard?lang=id');
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  }
}

test('only announces Portal connectivity recovery after the health probe succeeds', async ({ page, context }) => {
  await signIn(page);
  let probes = 0;
  await page.evaluate(() => {
    document.body.dataset.portalRecoveryCount = '0';
    window.addEventListener('portal:connection-restored', () => {
      document.body.dataset.portalRecoveryCount = String(Number(document.body.dataset.portalRecoveryCount) + 1);
    });
  });
  await page.route('**/api/v1/health', async (route) => {
    const status = ++probes === 1 ? 503 : 200;
    await route.fulfill({ status, json: { data: { status: status === 200 ? 'ok' : 'unavailable' } } });
  });

  await context.setOffline(true);
  await expect(page.getByText('You’re offline.', { exact: false })).toBeVisible();
  expect(probes).toBe(0);
  await context.setOffline(false);
  await expect(page.getByText('Checking server availability', { exact: false })).toBeVisible();
  await expect.poll(() => probes).toBe(1);
  await expect(page.locator('body')).toHaveAttribute('data-portal-recovery-count', '0');
  await expect(page.getByText('Checking server availability', { exact: false })).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-portal-recovery-count', '1');
  expect(probes).toBe(2);
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect(probes).toBe(2);
});

test('bounded probes distinguish an unavailable server from a disconnected browser in Indonesian', async ({ page, context }) => {
  await signIn(page, 'id');
  let probes = 0;
  await page.route('**/api/v1/health', async (route) => {
    const status = ++probes <= 3 ? 503 : 200;
    await route.fulfill({ status, json: { data: { status: status === 200 ? 'ok' : 'unavailable' } } });
  });

  await context.setOffline(true);
  await expect(page.getByText('Koneksi terputus.', { exact: false })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Koneksi tersedia, tetapi server belum bisa dijangkau.')).toBeVisible();
  expect(probes).toBe(3);
  await page.getByRole('button', { name: 'Periksa koneksi' }).click();
  await expect(page.getByText('Koneksi tersedia, tetapi server belum bisa dijangkau.')).toBeHidden();
  await expect.poll(() => probes).toBe(4);
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
});
