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
  await expect(page).toHaveURL(/\/dashboard/);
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
      data: { id: 10, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale, theme: 'light' } },
    } }));
    let finish!: () => void;
    const paused = new Promise<void>((resolve) => { finish = resolve; });
    await page.route('**/api/v1/users/42', async (route) => {
      await paused;
      await route.fulfill({ json: { data: {
        id: 42, name: 'Nara Lestari', email: 'nara@example.test', username: 'nara',
        is_admin: false, is_disabled: false, platform_role: 'app-admin',
        teams: [{ id: 3, name: 'Operasional' }, { id: 4, name: 'Pusat Bantuan' }],
        team_roles: [{ team_id: 3, roles: ['Koordinator'] }, { team_id: 4, roles: ['Member'] }],
        security: { email_verified: true, passkey_configured: true, totp_configured: true },
      } } });
    });
    await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));
    await page.route(/\/api\/v1\/users\/\d+\/history/, (route) => route.fulfill({ json: { data: [], meta: { next_cursor: null } } }));
    await page.goto(prefix + '/users/42?lang=' + locale + '&tab=' + tab);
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
    data: { id: 10, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  let attempt = 0;
  await page.route('**/api/v1/users/42', (route) => {
    if (++attempt === 1) return route.fulfill({ status: 404, json: { message: 'Not found' } });
    return route.fulfill({ json: { data: { id: 42, name: 'Nara Lestari', email: 'nara@example.test', is_disabled: false, is_admin: false } } });
  });
  await page.goto(prefix + '/users/42?lang=en');
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await expect(drawer.getByRole('alert')).toHaveText('Could not load user details.');
  await drawer.getByRole('button', { name: 'Try again' }).click();
  await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
  await expect(drawer.getByRole('alert')).toHaveCount(0);
  expect(attempt).toBe(2);
});
