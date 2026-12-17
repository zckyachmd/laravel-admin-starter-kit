import { expect, test } from '../cross-app-test';

for (const width of [370, 1440]) {
  test('user details preserve filters and show three security methods at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw Error('Use the disposable cross-app fixture.');
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: 7, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'id', theme: 'system' } },
    } }));
    await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: {
      data: { id: 42, name: 'Nara Lestari', email: 'nara@example.test', username: 'nara', is_disabled: false, is_admin: false, requires_setup: false,
        platform_role: 'app-admin', teams: [{ id: 3, name: 'Operasional' }], security: { email_verified: true, passkey_configured: false, totp_configured: true } },
    } }));
    await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));
    await page.goto('/users/42?lang=id&from=q%3DNara');
    const detail = page.getByRole('dialog', { name: 'Detail pengguna' });
    await expect(detail.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
    await expect(detail).toHaveAttribute('data-vaul-drawer-direction', 'right');
    await expect(detail.locator('.user-detail-name').getByText('Aktif', { exact: true })).toBeVisible();
    await expect(detail.getByText('Peran aplikasi', { exact: true })).toBeVisible();
    await detail.getByRole('link', { name: 'Akses', exact: true }).click();
    await expect(detail.getByText('Operasional', { exact: true })).toBeVisible();
    await expect(detail.getByText('Peran aplikasi', { exact: true })).toHaveCount(0);
    await detail.getByRole('link', { name: 'Keamanan', exact: true }).click();
    await expect(detail.getByRole('heading', { name: 'Pemulihan akses' })).toBeVisible();
    await expect(detail.getByText('Terverifikasi', { exact: true })).toBeVisible();
    await expect(detail.getByText('Belum diatur', { exact: true })).toBeVisible();
    await expect(detail.getByText('Autentikator (2FA)', { exact: true })).toBeVisible();
    const box = await detail.boundingBox();
    expect(box?.width).toBe(width === 370 ? 370 : 720);
    expect(box?.height).toBe(width === 370 ? 800 : 764);
    expect(box?.y).toBe(width === 370 ? 0 : 18);
    expect(box!.x + box!.width).toBe(width === 370 ? 370 : 1422);
    const capture = process.env.USER_DRAWER_CAPTURE_DIR;
    if (capture) await page.screenshot({ path: capture + '/users-security-' + width + '.png', animations: 'disabled' });
    await expect(detail.getByRole('button', { name: 'Kirim email verifikasi' })).toHaveCount(0);
    if (width === 370) await detail.getByRole('button', { name: 'Tutup detail pengguna' }).click();
    else await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/users\?q=Nara&lang=id$/);
    await expect(detail).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Pengguna', exact: true })).toBeFocused();
  });
}

test('authorized directory shortcut opens the verified-email confirmation and sends a bound empty JSON request', async ({ page }) => {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: 7, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
    meta: { account_preferences: { locale: 'en', theme: 'system' } },
  } }));
  const member = { id: 42, name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
    security: { email_verified: false, passkey_configured: true, totp_configured: true } };
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1,
      stats: { total: 1, active: 1, disabled: 0, requires_setup: 0 }, can_change_status: false },
  } }));
  let finishDetail: () => void = () => {};
  const detailResponse = new Promise<void>((resolve) => { finishDetail = resolve; });
  await page.route('**/api/v1/users/42', async (route) => {
    await detailResponse;
    await route.fulfill({ json: { data: member } });
  });
  let capabilityReads = 0;
  let allow = false;
  await page.route('**/api/v1/users/42/security-recovery', (route) => {
    capabilityReads++;
    return route.fulfill({ json: { data: {
      can_resend_verification: allow, can_disable_passkeys: false, can_disable_totp: false,
    } } });
  });
  let posts = 0;
  await page.route('**/api/v1/users/42/security-recovery/resend-verification', async (route) => {
    posts++;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({});
    const headers = await route.request().allHeaders();
    expect(headers['content-type']).toContain('application/json');
    expect(headers['x-expected-account']).toBe('7');
    expect(headers['x-xsrf-token']).toBeTruthy();
    expect(headers.origin).toBe(new URL(page.url()).origin);
    return route.fulfill({ status: 204 });
  });

  await page.goto('/users?lang=en');
  const action = page.getByRole('button', { name: 'Actions for Nara Lestari' });
  const menu = page.getByRole('menu', { name: 'Actions for Nara Lestari' });
  await expect(action).toBeVisible();
  expect(capabilityReads).toBe(0);
  const capability = () => page.waitForResponse((res) => new URL(res.url()).pathname.endsWith('/42/security-recovery'));
  const denial = capability();
  await action.click();
  await denial;
  await expect(menu.getByRole('menuitem', { name: 'Manage roles' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Send verification email' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  allow = true;
  await action.click();
  const shortcut = menu.getByRole('menuitem', { name: 'Send verification email' });
  await expect(shortcut).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'View details' })).toBeFocused();
  await expect(menu.getByRole('menuitem', { name: /Disable passkey|Disable authenticator/ })).toHaveCount(0);
  await shortcut.click();
  try {
    await expect(page).toHaveURL(/tab=security&action=verification/);
    const drawer = page.getByRole('dialog', { name: 'User details' });
    await expect(drawer.getByRole('button', { name: 'Close user details' })).toBeVisible();
    await expect(drawer.locator('[aria-busy=true] [data-slot=skeleton]').first()).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Send', exact: true })).toHaveCount(0);
    if (process.env.USER_DRAWER_CAPTURE_DIR) await page.screenshot({
      path: process.env.USER_DRAWER_CAPTURE_DIR + '/users-security-loading.png', animations: 'disabled',
    });
  } finally {
    finishDetail();
  }
  const confirmation = page.getByRole('group', { name: /Send a verification link/ });
  await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.mouse.click(20, 20);
  await expect(confirmation).toBeVisible();
  const emailAction = page.getByRole('button', { name: 'Send verification email' });
  await expect(emailAction).toHaveCount(0);
  const capture = process.env.USER_DRAWER_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: capture + '/users-security-confirm.png', animations: 'disabled' });
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(emailAction).toBeFocused();
  await emailAction.click();
  await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect(posts).toBe(0);
  await confirmation.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Verification email request accepted.')).toBeVisible();
  await expect(confirmation).toHaveCount(0);
  expect(posts).toBe(1);
  await expect(emailAction).toBeFocused();
});
