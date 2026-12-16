import { expect, test } from '@playwright/test';

const segment = process.env.CROSS_APP_PORTAL_PREFIX ?? '';
const prefix = segment ? `/${segment}` : '';

test(`topbar breadcrumb navigates account and Dashboard with prefix ${prefix || '(root)'}`, async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: {
    data: { portal_prefix: prefix.slice(1), password_recovery: 'off', passkey_sign_in: false },
  } }));
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: 9876, name: 'Nadia', email: 'nav@example.test' },
    meta: { account_preferences: { locale: 'id', theme: 'system', timezone: 'Asia/Jakarta' } },
  } }));
  await page.route('**/api/v1/account/sessions', (route) => route.fulfill({ json: { data: [] } }));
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
  await expect(englishTrail.getByText('Administration', { exact: true })).toBeVisible();
  await expect(englishTrail.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  await expect(englishTrail.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', `${prefix}/dashboard?lang=en`);
});
