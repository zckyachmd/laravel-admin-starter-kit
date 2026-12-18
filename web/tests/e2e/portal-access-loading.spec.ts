import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

const loadingBar = (page: Page) => page.evaluate(() => {
  const root = document.getElementById('root')!;
  const style = getComputedStyle(root, '::before');
  return { opacity: style.opacity, height: style.blockSize, animation: style.animationName };
});

for (const width of [1440, 390]) {
  test(`initial access check uses a thin delayed progress bar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release: () => void = () => {};
    const waitForRelease = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/v1/auth/session', async (route) => {
      await waitForRelease;
      await route.continue();
    });

    try {
      await page.goto('/dashboard?lang=id');
      const loading = page.getByRole('main', { name: 'Memuat Portal…' });
      await expect(loading).toBeVisible();
      await expect(loading.getByRole('status')).toHaveText('Menyiapkan ruang kerja Anda.');
      await expect(loading.getByRole('heading')).toHaveCount(0);
      await expect.poll(() => loadingBar(page)).toEqual({
        opacity: '1', height: '2px', animation: 'portal-boot-indicator-static',
      });
      await expect(page.getByRole('navigation')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      release();
      await expect(page).toHaveURL(/\/login\?lang=id$/);
      await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
      await expect(loading).toHaveCount(0);
    } finally {
      release();
    }
  });
}

test('one loading state spans authenticated boot when an older API omits preferences', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=id');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();

  let releaseSession: () => void = () => {};
  let releasePreferences: () => void = () => {};
  const sessionHeld = new Promise<void>((resolve) => { releaseSession = resolve; });
  const preferencesHeld = new Promise<void>((resolve) => { releasePreferences = resolve; });
  let sessionReads = 0;
  let preferenceReads = 0;
  await page.route('**/api/v1/auth/session', async (route) => {
    sessionReads++;
    await sessionHeld;
    const response = await route.fetch();
    const { data } = await response.json();
    await route.fulfill({ response, json: { data } });
  });
  await page.route('**/api/v1/account/preferences', async (route) => {
    preferenceReads++;
    await preferencesHeld;
    await route.continue();
  });

  try {
    await page.reload();
    const loading = page.getByRole('main', { name: 'Memuat Portal…' });
    await expect(loading).toBeVisible();
    await expect.poll(() => sessionReads).toBe(1);
    await expect.poll(async () => (await loadingBar(page)).opacity).toBe('1');
    expect(preferenceReads).toBe(0);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    releaseSession();
    await expect.poll(() => preferenceReads).toBe(1);
    await expect(loading).toBeVisible();
    await expect.poll(async () => (await loadingBar(page)).opacity).toBe('1');
    await expect(page.locator('.portal-workspace')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toHaveCount(0);
    releasePreferences();
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
    await expect(loading).toHaveCount(0);
    await page.getByRole('button', { name: 'Menu akun', exact: true }).click();
    await page.getByRole('group', { name: 'Menu akun', exact: true }).getByRole('link', { name: 'Bantuan', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Bantuan', exact: true })).toBeVisible();
    expect(sessionReads).toBe(1);
    expect(preferenceReads).toBe(1);
  } finally {
    releaseSession();
    releasePreferences();
  }
});

test('a warm authenticated refresh has no full-screen loading flash or initial route animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=id');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Dasbor', exact: true });
  await expect(heading).toBeVisible();

  await page.addInitScript(() => {
    let flashed = false;
    const observe = () => { flashed ||= !!document.querySelector('.portal-access-loading h1'); };
    const observer = new MutationObserver(observe);
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener('assert-no-portal-flash', () => {
      observer.disconnect();
      document.documentElement.dataset.portalBootFlash = String(flashed);
    }, { once: true });
  });
  await page.reload();
  await expect(heading).toBeVisible();
  const opacity = await page.locator('.dashboard-hero').evaluate((hero) => {
    // Read the real animation at its first frame, not just Playwright visibility.
    const animation = hero.getAnimations().find((item) => item instanceof CSSAnimation && item.animationName === 'dashboard-enter');
    if (animation) { animation.currentTime = 0; animation.pause(); }
    return Number(getComputedStyle(hero).opacity);
  });
  expect(opacity).toBeGreaterThanOrEqual(.95);
  await page.evaluate(() => document.dispatchEvent(new Event('assert-no-portal-flash')));
  await expect(page.locator('html')).toHaveAttribute('data-portal-boot-flash', 'false');
  await expect(page.locator('.portal-route-progress')).toHaveAttribute('data-state', 'idle');
  await expect(page.locator('.portal-access-loading')).toHaveCount(0);
});

test('cold authenticated boot overlaps router download and saves a preferences round trip', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=id');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Dasbor', exact: true });
  await expect(heading).toBeVisible();

  const delay = () => new Promise<void>((resolve) => { setTimeout(resolve, 250); });
  let retainPreferences = true;
  let sessionStart = 0;
  let routerStart = 0;
  let capabilitiesEnd = 0;
  let preferenceReads = 0;
  await page.route(/\/portal-assets\/assets\/router-[^/]+\.js$/, (route) => {
    routerStart = Date.now();
    return route.continue();
  });
  await page.route('**/api/v1/auth/capabilities', async (route) => {
    await delay();
    capabilitiesEnd = Date.now();
    await route.continue();
  });
  await page.route('**/api/v1/auth/session', async (route) => {
    sessionStart = Date.now();
    expect(route.request().headers().prefer).toBe('include-account-preferences');
    await delay();
    if (retainPreferences) {
      await route.continue();
    } else {
      const response = await route.fetch();
      const { data } = await response.json();
      await route.fulfill({ response, json: { data } });
    }
  });
  await page.route('**/api/v1/account/preferences', async (route) => {
    preferenceReads++;
    await delay();
    await route.continue();
  });

  const refreshTime = async () => {
    const start = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await heading.waitFor();
    return Date.now() - start;
  };

  const bundledMs = await refreshTime();
  expect(routerStart).toBeGreaterThan(0);
  expect(routerStart).toBeLessThan(capabilitiesEnd);
  expect(sessionStart).toBeGreaterThanOrEqual(capabilitiesEnd);
  expect(preferenceReads).toBe(0);

  retainPreferences = false;
  const fallbackMs = await refreshTime();
  expect(preferenceReads).toBe(1);
  expect(fallbackMs - bundledMs).toBeGreaterThanOrEqual(150);
  console.log(`Portal boot, simulated 250ms API RTT: bundled ${bundledMs}ms, sequential fallback ${fallbackMs}ms.`);
});

test('dark mobile boot paints a single safe surface before the app bundle arrives', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/assets/index-*.js', async (route) => {
    await held;
    await route.continue();
  });
  try {
    await page.goto('/dashboard?lang=id', { waitUntil: 'commit' });
    const initial = page.getByRole('main', { name: 'Application', exact: true });
    await expect(initial).toBeVisible();
    await expect(initial).toHaveCSS('background-color', 'rgb(20, 21, 24)');
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName('first-paint').length)).toBe(1);
    await expect.poll(() => loadingBar(page)).toEqual({
      opacity: '1', height: '2px', animation: 'portal-boot-indicator-static',
    });
    await page.addStyleTag({ content: ':root { --portal-safe-top: 47px; }' });
    await expect.poll(() => page.locator('#root').evaluate((root) => getComputedStyle(root, '::before').top)).toBe('47px');
    await expect(page.locator('link[href*="fonts.googleapis.com"]')).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    release();
    await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
    await expect(initial).toHaveCount(0);
    await expect.poll(async () => (await loadingBar(page)).animation).toBe('none');
  } finally {
    release();
  }
});

test('slow first access holds below full, then completes once after the sign-in view is ready', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'portal-boot-finish' || event.animationName === 'portal-route-settle') {
        const counts = document.documentElement.dataset;
        const key = event.animationName === 'portal-boot-finish' ? 'bootFinishes' : 'routeFinishes';
        counts[key] = String(Number(counts[key] ?? 0) + 1);
      }
    });
  });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/auth/session', async (route) => {
    await held;
    await route.continue();
  });

  try {
    await page.goto('/dashboard?lang=en');
    await expect(page.getByRole('main', { name: 'Loading Portal…' })).toBeVisible();
    const sample = () => page.locator('#root').evaluate((root) => {
      const { transform, opacity, animationIterationCount } = getComputedStyle(root, '::before');
      return { scale: new DOMMatrixReadOnly(transform).a, opacity, animationIterationCount };
    });
    await expect.poll(sample, { timeout: 6500 }).toEqual({
      scale: .88, opacity: '1', animationIterationCount: '1',
    });
    await expect(page.locator('html')).not.toHaveAttribute('data-boot-finishes');
    release();

    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-boot-finishes', '1');
    await expect(page.locator('#root')).toHaveAttribute('data-portal-boot', 'ready');
    await expect(page.locator('html')).not.toHaveAttribute('data-route-finishes');
  } finally {
    release();
  }
});

test('offline startup makes no capability request until connectivity returns', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }));
  let capabilityReads = 0;
  await page.route('**/api/v1/auth/capabilities', async (route) => {
    capabilityReads++;
    await route.continue();
  });
  await page.goto('/dashboard?lang=id');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
  const action = await page.getByRole('button', { name: 'Periksa koneksi' }).boundingBox();
  const illustration = await page.locator('.error-layout-illustration').boundingBox();
  expect((action?.y ?? 0) + (action?.height ?? 0)).toBeLessThan(illustration?.y ?? 0);
  const capture = process.env.PORTAL_CONNECTION_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/connection-offline-390.png`, animations: 'disabled' });
  expect(capabilityReads).toBe(0);
  await page.getByRole('button', { name: 'Periksa koneksi' }).click();
  await expect(page.getByRole('status')).toContainText('Belum tersambung.');
  await expect(page.locator('#root')).toHaveAttribute('data-portal-boot', 'ready');
  expect(capabilityReads).toBe(0);

  await page.evaluate(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
  expect(capabilityReads).toBe(1);
});

test('reuses a preference seed only while the resumed session is the same account', async ({ page }) => {
  const first = { id: fixtureId(81), name: 'First Fixture', email: 'first@example.test' };
  const next = { id: fixtureId(82), name: 'Second Fixture', email: 'second@example.test' };
  let identity = first;
  let resumeReads = 0;
  const preferenceAccounts: (string | undefined)[] = [];
  await page.route('**/api/v1/auth/session', (route) => {
    const include = route.request().headers().prefer === 'include-account-preferences';
    if (!include) resumeReads++;
    return route.fulfill({ json: {
      data: identity,
      ...(include && identity.id === first.id ? { meta: { account_preferences: { locale: 'id', theme: 'dark', timezone: 'Asia/Jakarta' } } } : {}),
    } });
  });
  await page.route('**/api/v1/account/preferences', (route) => {
    preferenceAccounts.push(route.request().headers()['x-expected-account']);
    return route.fulfill({ json: { data: { locale: 'en', theme: 'light', timezone: 'UTC' } } });
  });

  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'dark');
  expect(preferenceAccounts).toHaveLength(0);

  const sameAccount = page.waitForResponse('**/api/v1/auth/session');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await sameAccount;
  await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
  expect(preferenceAccounts).toHaveLength(0);
  await expect.poll(() => resumeReads).toBeGreaterThan(0);

  identity = next;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'light');
  expect(preferenceAccounts).toEqual([String(next.id)]);
});
