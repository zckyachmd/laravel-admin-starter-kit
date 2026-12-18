import { fixtureId } from '../support/fixture-id';
import type { Page } from '@playwright/test';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

async function signIn(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

for (const { width, tab, locale, title, loading } of [
  { width: 1440, tab: 'summary', locale: 'id', title: 'Detail pengguna', loading: 'Memuat detail pengguna' },
  { width: 390, tab: 'summary', locale: 'en', title: 'User details', loading: 'Loading user details' },
  { width: 320, tab: 'security', locale: 'id', title: 'Detail pengguna', loading: 'Memuat detail pengguna' },
  { width: 390, tab: 'history', locale: 'id', title: 'Detail pengguna', loading: 'Memuat detail pengguna' },
]) {
  test('detail layout is stable through loading: ' + width + ' ' + tab, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(10), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale, theme: 'light' } },
    } }));
    let finish!: () => void;
    const paused = new Promise<void>((resolve) => { finish = resolve; });
    await page.route(`**/api/v1/users/${fixtureId(42)}`, async (route) => {
      await paused;
      await route.fulfill({ json: { data: {
        id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', username: 'nara',
        is_admin: false, is_disabled: false, platform_role: 'app-admin',
        teams: [{ id: fixtureId(3), name: 'Operasional' }, { id: fixtureId(4), name: 'Pusat Bantuan' }],
        team_roles: [{ team_id: fixtureId(3), roles: ['Koordinator'] }, { team_id: fixtureId(4), roles: ['Member'] }],
        security: { email_verified: true, passkey_configured: true, totp_configured: true },
      } } });
    });
    await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery`, (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));
    await page.route(/\/api\/v1\/users\/[0-9a-f-]+\/history/, (route) => route.fulfill({ json: { data: [], meta: { next_cursor: null } } }));
    await page.goto(prefix + `/users/${fixtureId(42)}?lang=` + locale + '&tab=' + tab);
    const drawer = page.getByRole('dialog', { name: title });
    const busy = drawer.locator('[aria-busy=true]');
    try {
      await expect(drawer.getByRole('button', { name: /tutup detail|close user details/i })).toBeVisible();
      await expect(busy).toBeVisible();
      await expect(drawer.getByRole('status')).toHaveText(loading);
      await expect(busy.locator('[data-current=true]')).toBeVisible();
      await expect(busy.locator('[data-slot=skeleton]').first()).toHaveCSS('animation-name', 'none');
      const loadingBounds = (await busy.locator('.user-detail-body').boundingBox())!;
      const loadingTabs = (await busy.locator('.user-detail-tabs').boundingBox())!;
      const roleTitle = locale === 'id' ? 'Peran aplikasi' : 'Application role';
      const summaryRole = (container: typeof busy) => container.locator('.user-detail-summary h3').filter({ hasText: roleTitle });
      const loadingRoleTop = tab === 'summary' ? (await summaryRole(busy).boundingBox())?.y : undefined;
      await expect(busy.getByRole('link')).toHaveCount(0);
      await expect(busy.getByRole('button')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('loading.png'), animations: 'disabled' });
      finish();
      await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
      const loadedBounds = (await drawer.locator('.user-detail-body').boundingBox())!;
      const loadedTabs = (await drawer.locator('.user-detail-tabs').boundingBox())!;
      expect(loadedBounds.y).toBe(loadingBounds.y);
      expect(loadedTabs).toEqual(loadingTabs);
      if (loadingRoleTop !== undefined) {
        const readyRoleTop = (await summaryRole(drawer).boundingBox())!.y;
        expect(Math.abs(readyRoleTop - loadingRoleTop)).toBeLessThanOrEqual(4);
      }
    } finally { finish(); }
    await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('loaded.png'), animations: 'disabled' });
  });
}

test('failed user detail can be retried in the same drawer', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(10), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  let attempt = 0;
  await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => {
    if (++attempt === 1) return route.fulfill({ status: 404, json: { message: 'Not found' } });
    return route.fulfill({ json: { data: { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_disabled: false, is_admin: false } } });
  });
  await page.goto(prefix + `/users/${fixtureId(42)}?lang=en`);
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await expect(drawer.getByRole('alert')).toHaveText('Could not load user details.');
  await drawer.getByRole('button', { name: 'Try again' }).click();
  await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  expect(attempt).toBe(2);
});

async function signInFixture(page: Page, baseURL: string | undefined) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!baseURL || !password) throw Error('Use the disposable cross-app fixture.');
  const headers = { Origin: new URL(baseURL).origin, Accept: 'application/json' };
  const csrf = await page.request.get('/api/v1/auth/csrf', { headers });
  expect(csrf.status()).toBe(204);
  const xsrf = (await page.context().cookies()).find(({ name }) => name === 'XSRF-TOKEN')?.value;
  if (!xsrf) throw Error('Missing the fixture CSRF cookie.');
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { ...headers, 'X-XSRF-TOKEN': decodeURIComponent(xsrf) },
    data: { email: 'browser-fixture@example.test', password },
  });
  expect(login.status()).toBe(200);
}

for (const width of [320, 390, 1440]) {
  test('detail keeps independent tab loading local at ' + width, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signInFixture(page, baseURL);
    const gates: Array<() => void> = [];
    function pause() {
      return new Promise<void>((resolve) => { gates.push(resolve); });
    }
    const member = {
      id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_disabled: false, is_admin: false, teams: [],
      security: { email_verified: false, passkey_configured: false, totp_configured: false },
    };
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    } }));
    await page.route(`**/api/v1/users/${fixtureId(42)}`, async (route) => {
      await pause();
      await route.fulfill({ json: { data: member } });
    });
    let historyReads = 0;
    await page.route(/\/api\/v1\/users\/42\/history(?:\?.*)?$/, async (route) => {
      if (++historyReads === 1) {
        await pause();
        return route.fulfill({ json: { data: [], meta: { next_cursor: null } } });
      }
      return route.fulfill({ status: 503 });
    });
    await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery`, async (route) => {
      await pause();
      await route.fulfill({ json: { data: { can_resend_verification: true } } });
    });
    const snap = (name: string) => page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
    try {
      await page.goto(prefix + `/users/${fixtureId(42)}?tab=history&lang=en`);
      const drawer = page.getByRole('dialog', { name: 'User details' });
      const rows = drawer.locator('.user-detail-body [aria-hidden=true]').filter({ has: page.locator('[data-slot=skeleton]') });
      const body = drawer.locator('.user-detail-body');
      const bar = page.locator('.portal-route-progress');
      await expect(drawer.locator('.user-detail-panel')).toHaveAttribute('aria-busy', 'true');
      await expect(drawer.getByRole('status')).toHaveText('Loading user details');
      const before = await body.locator('h3').boundingBox();
      await snap('history-wait-detail');
      await expect.poll(() => gates.length).toBe(1);
      gates[0]!();
      await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
      await expect(drawer.locator('.status-history')).toHaveAttribute('aria-busy', 'true');
      const after = await body.locator('h3').boundingBox();
      expect(after).toEqual(before);
      await expect(bar).toHaveAttribute('data-state', 'idle');
      await snap('history-wait-feed');
      await expect.poll(() => gates.length).toBe(2);
      expect.soft(await rows.first().locator('.status-history-loading-row').count()).toBe(2);
      expect.soft(await drawer.getByRole('status').evaluate((node) => Boolean(node.closest('[aria-busy=true]')))).toBe(false);
      gates[1]!();
      await expect(drawer.getByText('No events recorded for this account.')).toBeVisible();
      await expect(body.locator('[data-slot=skeleton]')).toHaveCount(0);

      await drawer.getByRole('link', { name: 'Security' }).click();
      await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
      await expect(drawer.getByText('Not verified', { exact: true })).toBeVisible();
      await expect(drawer.getByRole('button', { name: /send verification/i })).toHaveCount(0);
      await expect(bar).toHaveAttribute('data-state', 'idle');
      await expect.poll(() => gates.length).toBe(3);
      await snap('security-wait-actions');
      expect.soft(await drawer.getByRole('status').allTextContents()).toContain('Checking available security actions…');
      gates[2]!();
      await expect(drawer.getByRole('button', { name: /send verification/i })).toBeVisible();
      await expect(drawer.getByRole('status')).toHaveCount(0);
      await snap('security-ready');

      await drawer.getByRole('link', { name: 'History' }).click();
      await expect(drawer.getByRole('alert')).toBeVisible();
      await expect(drawer.getByRole('button', { name: 'Try again' })).toBeVisible();
      await expect(body.locator('[data-slot=skeleton]')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    } finally { gates.forEach((resolve) => resolve()); }
  });
}

test('drawer reopens cached identity without hiding it on background refresh', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const first = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_disabled: false, is_admin: false };
  const second = { id: fixtureId(43), name: 'Dimas Wibowo', email: 'dimas@example.test', is_disabled: false, is_admin: false };
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [first, second], meta: { current_page: 1, last_page: 1, per_page: 25, total: 2 },
  } }));
  await signInFixture(page, baseURL);
  let firstReads = 0;
  let resumeFirst!: () => void;
  const waitingFirst = new Promise<void>((resolve) => { resumeFirst = resolve; });
  await page.route(`**/api/v1/users/${fixtureId(42)}`, async (route) => {
    if (++firstReads > 1) await waitingFirst;
    await route.fulfill({ json: { data: first } });
  });
  let resumeSecond!: () => void;
  const waitingSecond = new Promise<void>((resolve) => { resumeSecond = resolve; });
  await page.route(`**/api/v1/users/${fixtureId(43)}`, async (route) => {
    await waitingSecond;
    await route.fulfill({ json: { data: second } });
  });
  await page.clock.install();
  await page.goto(prefix + '/users?lang=en');
  const drawer = page.getByRole('dialog', { name: 'User details' });
  async function open(name: string) {
    await page.getByRole('button', { name: 'Actions for ' + name }).click();
    await page.getByRole('menuitem', { name: 'View details' }).click();
  }
  async function close() {
    await drawer.getByRole('button', { name: 'Close user details' }).click();
    await expect(page).toHaveURL(/\/users\?lang=en$/);
  }
  try {
    await open(first.name);
    await expect(drawer.getByRole('heading', { name: first.name })).toBeVisible();
    await close();
    await page.clock.fastForward(16_000);
    await open(first.name);
    await expect.poll(() => firstReads).toBe(2);
    await expect(drawer.getByRole('heading', { name: first.name })).toBeVisible();
    await expect(drawer.locator('[data-slot=skeleton]')).toHaveCount(0);
    resumeFirst();
    await close();

    await open(second.name);
    await expect(drawer.locator('.user-detail-panel')).toHaveAttribute('aria-busy', 'true');
    await expect(drawer.getByText(first.name, { exact: true })).toHaveCount(0);
    await expect(page.locator('.portal-route-progress')).toHaveAttribute('data-state', 'idle');
    resumeSecond();
    await expect(drawer.getByRole('heading', { name: second.name })).toBeVisible();
  } finally { resumeFirst(); resumeSecond(); }
});
