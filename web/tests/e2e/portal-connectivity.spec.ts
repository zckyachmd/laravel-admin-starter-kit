import { expect, test, type Page } from '../cross-app-test';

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
  await expect(page.locator('.portal-service-status').filter({ hasText: 'Service status: Online' })).toBeVisible();
  let probes = 0;
  await page.evaluate(() => {
    document.body.dataset.portalRecoveryCount = '0';
    window.addEventListener('health:connection-restored', () => {
      document.body.dataset.portalRecoveryCount = String(Number(document.body.dataset.portalRecoveryCount) + 1);
    });
  });
  await page.route('**/api/v1/health', async (route) => {
    const status = ++probes === 1 ? 503 : 200;
    await route.fulfill({ status, json: { data: { status: status === 200 ? 'ok' : 'unavailable' } } });
  });

  await context.setOffline(true);
  await expect(page.getByText('You’re offline.', { exact: false })).toBeVisible();
  await expect(page.locator('.portal-service-status').filter({ hasText: 'Service status: Offline' })).toHaveAttribute('data-service-status', 'offline');
  expect(probes).toBe(0);
  await context.setOffline(false);
  await expect(page.locator('.portal-service-status').filter({ hasText: 'Service status: Checking' })).toHaveAttribute('data-service-status', 'reconnecting');
  await expect.poll(() => probes).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect(probes).toBe(1);
  await expect(page.locator('body')).toHaveAttribute('data-portal-recovery-count', '0');
  await expect(page.locator('body')).toHaveAttribute('data-portal-recovery-count', '1');
  expect(probes).toBe(2);
  await expect(page.locator('.portal-service-status').filter({ hasText: 'Service status: Online' })).toHaveAttribute('data-service-status', 'connected');
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  expect(probes).toBe(2);
});

test('bounded probes distinguish an unavailable server from a disconnected browser in Indonesian', async ({ page, context }) => {
  await signIn(page, 'id');
  await expect(page.locator('.portal-service-status').filter({ hasText: 'Status layanan: Daring' })).toBeVisible();
  let probes = 0;
  await page.route('**/api/v1/health', async (route) => {
    const status = ++probes <= 3 ? 503 : 200;
    await route.fulfill({ status, json: { data: { status: status === 200 ? 'ok' : 'unavailable' } } });
  });

  await context.setOffline(true);
  await expect(page.getByText('Koneksi terputus.', { exact: false })).toBeVisible();
  await context.setOffline(false);
  const unavailable = page.locator('[data-sonner-toast]').filter({ hasText: 'Koneksi tersedia, tetapi server belum bisa dijangkau.' });
  await expect(unavailable).toHaveCount(1);
  await expect(unavailable).toBeVisible();
  await expect(page.locator('main').getByText('Koneksi tersedia, tetapi server belum bisa dijangkau.')).toHaveCount(0);
  expect(probes).toBe(3);
  await expect(page.locator('.portal-service-status').filter({ hasText: 'Status layanan: Tidak tersedia' })).toHaveAttribute('data-service-status', 'degraded');
  await unavailable.getByRole('button', { name: 'Periksa koneksi' }).click();
  await expect(page.getByText('Koneksi tersedia, tetapi server belum bisa dijangkau.')).toBeHidden();
  await expect.poll(() => probes).toBe(4);
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
});


test('footer waits for one real health response and respects reduced motion', async ({ page }) => {
  let probes = 0;
  let release = () => {};
  const reply = new Promise<void>((resolve) => { release = resolve; });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/health', async (route) => {
    probes++;
    await reply;
    await route.fulfill({ json: { data: { status: 'ok' } } });
  });

  await signIn(page);
  const status = page.locator('.portal-service-status').filter({ hasText: 'Service status: Checking' });
  await expect(status).toHaveAttribute('data-service-status', 'checking');
  await expect.poll(() => probes).toBe(1);
  release();

  const online = page.locator('.portal-service-status').filter({ hasText: 'Service status: Online' });
  await expect(online).toHaveAttribute('data-service-status', 'connected');
  await expect(online).not.toHaveAttribute('tabindex');
  await expect(page.getByRole('contentinfo').locator('.portal-footer-version')).toHaveText(/^V\. /);
  await online.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toHaveText('Service status: Online');
  const bounds = (await tooltip.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(12);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(308);

  expect(await online.locator('.portal-service-dot').evaluate((dot) => getComputedStyle(dot, '::after').animationName)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const heartbeat = await online.locator('.portal-service-dot').evaluate((dot) => {
    const { animationName, animationDuration, animationIterationCount } = getComputedStyle(dot, '::after');
    return { animationName, animationDuration, animationIterationCount };
  });
  expect(heartbeat).toEqual({
    animationName: 'portal-service-heartbeat', animationDuration: '2.4s', animationIterationCount: 'infinite',
  });
  const url = page.url();
  await online.click();
  await expect(page).toHaveURL(url);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`Portal shows offline state and reconnects to the real API at ${viewport.width}px`, async ({ page, context }) => {
    await page.setViewportSize(viewport);
    await signIn(page, 'id');
    const status = page.locator('.portal-service-status').filter({ hasText: /^Status layanan:/ });
    await expect(status).toHaveAttribute('data-service-status', 'connected');

    await context.setOffline(true);
    const offline = page.locator('[data-sonner-toast]').filter({ hasText: 'Koneksi terputus.' });
    await expect(offline).toHaveCount(1);
    await expect(offline).toBeVisible();
    await expect(page.locator('main').getByText('Koneksi terputus.', { exact: false })).toHaveCount(0);
    await expect(status).toHaveAttribute('data-service-status', 'offline');
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    await expect(page.getByRole('button', { name: 'Periksa koneksi' })).toHaveCount(0);
    await expect(page.getByText(/Portal akan memeriksa ulang/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    const capture = process.env.PORTAL_OFFLINE_CAPTURE_DIR;
    if (capture) await page.screenshot({ path: `${capture}/portal-offline-${viewport.width}.png`, animations: 'disabled' });

    const recovered = page.waitForResponse((response) => response.url().endsWith('/api/v1/health') && response.ok());
    await context.setOffline(false);
    await recovered;
    await expect(page.getByText('Koneksi terputus.', { exact: false })).toBeHidden();
    await expect(status).toHaveAttribute('data-service-status', 'connected');
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  });
}

test('an online service failure invalidates stale green, then one manual check restores it', async ({ page }) => {
  await signIn(page);
  const status = page.locator('.portal-service-status');
  await expect(status).toHaveAttribute('data-service-status', 'connected');
  let probes = 0;
  let failed = true;
  await page.route('**/api/v1/health', async (route) => {
    probes++;
    await route.fulfill({ status: failed ? 503 : 200, json: { data: { status: failed ? 'unavailable' : 'ok' } } });
  });
  await page.route((url) => url.pathname === '/api/v1/users',
    (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }));
  await page.locator('.dashboard-overview-card').getByRole('link', { name: /User directory/i }).click();
  await expect(status).toHaveAttribute('data-service-status', 'degraded');
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  expect(probes).toBeLessThanOrEqual(2); // initial check plus evidence, no polling
  const before = probes;
  failed = false;
  await page.getByRole('button', { name: 'Check connection', exact: true }).click();
  await expect(status).toHaveAttribute('data-service-status', 'connected');
  expect(probes).toBe(before + 1);
});
