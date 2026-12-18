import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const segment = process.env.CROSS_APP_PORTAL_PREFIX ?? '';
const prefix = segment ? `/${segment}` : '';

test(`topbar breadcrumb navigates account and Dashboard with prefix ${prefix || '(root)'}`, async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: {
    data: { portal_prefix: prefix.slice(1), password_recovery: 'off', passkey_sign_in: false },
  } }));
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(9876), name: 'Nadia', email: 'nav@example.test', navigation: { users: true, roles: true, activity: false, audit_trail: false, settings: false, diagnostics: false } },
    meta: { account_preferences: { locale: 'id', theme: 'system', timezone: 'Asia/Jakarta' } },
  } }));
  await page.route('**/api/v1/account/sessions', (route) => route.fulfill({ json: { data: [] } }));
  // The mocked identity has no real session cookie for the Security tab's recovery request.
  await page.route('**/api/v1/account/factor-recovery', (route) => route.fulfill({ json: { data: [] } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${prefix}/account?lang=id#account-security`);
  const trail = page.getByRole('navigation', { name: 'Lokasi halaman' });
  await expect(trail.locator('[aria-current="page"]')).toHaveText('Keamanan');
  await expect(page.locator('#account-security')).toBeFocused();
  await expect(trail.getByRole('link', { name: 'Akun', exact: true })).toHaveAttribute('href', `${prefix}/account?lang=id`);
  await expect(trail.getByRole('link', { name: 'Dasbor' })).toHaveAttribute('href', `${prefix}/dashboard?lang=id`);
  await page.setViewportSize({ width: 320, height: 820 });
  await expect(trail.getByRole('link', { name: 'Akun', exact: true })).toHaveCount(0);
  await expect(trail.locator('[aria-current="page"]')).toBeVisible();
  await expect(trail.getByRole('link', { name: 'Dasbor' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Menu akun' })).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 900 });
  const account = trail.getByRole('link', { name: 'Akun', exact: true });
  await account.focus();
  await page.keyboard.press('Enter');
  await expect(trail.locator('[aria-current="page"]')).toHaveText('Akun');
  const sections = page.getByRole('navigation', { name: 'Pengaturan akun' });
  for (const section of ['profile', 'appearance', 'security', 'sessions']) {
    const hash = `#account-${section}`;
    await sections.locator(`a[href$="${hash}"]`).click();
    await expect(page.locator(hash)).toBeFocused();
    await expect(page).toHaveURL((url) => url.pathname + url.search + url.hash === `${prefix}/account?lang=id${hash}`);
  }
  await trail.getByRole('link', { name: 'Dasbor' }).click();
  await expect(trail.locator('[aria-current="page"]')).toHaveText('Dasbor');
  await expect(trail.getByRole('link')).toHaveCount(0);
  await expect(trail.getByRole('listitem')).toHaveCount(1);
  await page.goto(`${prefix}/users?lang=en`);
  const englishTrail = page.getByRole('navigation', { name: 'Page location' });
  await expect(englishTrail.getByText('Access', { exact: true })).toBeVisible();
  await expect(englishTrail.getByRole('link', { name: 'Access' })).toHaveCount(0);
  await expect(englishTrail.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', `${prefix}/dashboard?lang=en`);
});

test('with denied module flags, direct routes and Help do not expose restricted modules', async ({ page }) => {
  test.skip(prefix !== '', 'The prefix fixture has separate navigation coverage.');
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(9876), name: 'Nadia', email: 'nav@example.test',
      navigation: { users: false, roles: false, activity: false, audit_trail: false, settings: false, diagnostics: false } },
    meta: { account_preferences: { locale: 'en', theme: 'system' } },
  } }));
  const settingsRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/settings') settingsRequests.push(request.url());
  });
  await page.goto('/settings?lang=en');
  await expect(page.getByText('Access was denied. Contact your administrator if this continues.')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: /Settings|Diagnostics/ })).toHaveCount(0);
  expect(settingsRequests).toEqual([]);
  await page.goto('/dashboard?lang=en');
  await expect(page.getByRole('main').getByRole('link', { name: /Profile/ })).toBeVisible();
  await expect(page.getByRole('main').locator('a[href^="/users"], a[href^="/settings"]')).toHaveCount(0);
  await page.goto('/help?lang=en');
  await expect(page.getByRole('main').locator('a[href^="/dashboard"]')).toBeVisible();
  await expect(page.getByRole('main').locator('a[href^="/users"], a[href^="/settings"]')).toHaveCount(0);
});

test('read-only navigation and direct routes make the same Activity and Audit decisions', async ({ page }) => {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(9876), name: 'Nadia', email: 'nav@example.test', active_team_id: fixtureId(3), active_team_read_only: true,
      navigation: { users: true, roles: true, activity: true, audit_trail: true, settings: false, diagnostics: false } },
    meta: { account_preferences: { locale: 'en', theme: 'system' } },
  } }));
  const dataRequests: string[] = [];
  await page.route(/\/api\/v1\/teams\/3\/(?:activity|audit-trail)(?:\?|$)/, (route) => {
    dataRequests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 403, json: {} });
  });
  for (const path of ['/activity', '/audit-trail']) {
    await page.goto(prefix + path + '?lang=en');
    await expect(page.getByText('Access was denied. Contact your administrator if this continues.')).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(nav.getByRole('link', { name: 'Teams', exact: true })).toBeVisible();
    await expect(nav.getByRole('link', { name: /^(Activity|Audit trail)$/i })).toHaveCount(0);
  }
  expect(dataRequests).toEqual([]);
});
