import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

for (const width of [320, 390, 768, 1440]) {
  test('user details preserve filters and show three security methods at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw Error('Use the disposable cross-app fixture.');
    await page.goto(prefix + '/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === prefix + '/dashboard');
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: 7, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: width !== 390 } },
      meta: { account_preferences: { locale: 'id', theme: 'system' } },
    } }));
    await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: {
      data: { id: 42, name: 'Nara Lestari', email: 'nara@example.test', username: 'nara', is_disabled: false, is_admin: false, requires_setup: false,
        platform_role: 'app-admin', teams: width === 768 ? [] : [{ id: 3, name: 'Operasional' }, { id: 4, name: 'Pusat Bantuan' }],
        team_roles: [{ team_id: 3, roles: ['Koordinator', 'Reviewer'] }, { team_id: 4, roles: ['Anggota'] }], security: { email_verified: true, passkey_configured: false, totp_configured: true } },
    } }));
    await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));
    if (width === 1440) await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: 42, name: 'Nara Lestari', email: 'nara@example.test', is_disabled: false, is_admin: false, requires_setup: false }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, has_more: false },
    } }));
    await page.goto(prefix + '/users/42?lang=id&from=q%3DNara' + (width === 320 ? '&tab=access' : ''));
    const detail = page.getByRole('dialog', { name: 'Detail pengguna' });
    await expect(detail.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
    await expect(detail).toHaveAttribute('data-vaul-drawer-direction', 'right');
    await expect(detail.locator('.user-detail-identity').getByText('nara@example.test', { exact: true })).toBeVisible();
    await expect(detail.locator('.users-avatar [data-presence=unknown]')).toBeVisible();
    await expect(detail.getByRole('heading', { name: 'Akses seluruh portal' })).toBeVisible();
    await expect(detail.getByRole('link', { name: 'Ringkasan', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(detail.getByRole('link', { name: 'Akses', exact: true })).toHaveCount(0);
    const capture = process.env.USER_DRAWER_CAPTURE_DIR;
    const membership = detail.getByRole('heading', { name: 'Keanggotaan per tim' });
    await expect(membership).toBeVisible();
    if (width === 320) await expect(membership).toBeFocused();
    const teams = detail.locator('.user-detail-teams');
    if (width === 768) {
      await expect(detail.getByText('Belum tergabung dalam tim.')).toBeVisible();
      await expect(teams).toHaveCount(0);
    } else {
      const firstTeam = teams.getByRole('listitem').filter({hasText: 'Operasional'});
      await expect(firstTeam.getByText('Koordinator')).toBeVisible();
      await expect(firstTeam.getByText('Reviewer')).toBeVisible();
      await expect(teams.getByRole('listitem').last().getByText('Anggota')).toBeVisible();
      await expect(teams.getByRole('listitem').last()).toHaveCSS('border-bottom-width', '0px');
    }
    const manage = detail.getByRole('link', { name: 'Kelola peran aplikasi' });
    if (width === 390) await expect(manage).toHaveCount(0);
    else {
      await expect(manage).toHaveAttribute('href', prefix + '/roles?user=42&lang=id');
      if (width === 320) expect((await manage.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    if (capture) await page.screenshot({ path: capture + '/users-access-' + width + '.png', animations: 'disabled' });
    await expect(detail.getByRole('link', { name: 'Kelola tim' })).toHaveCount(0);
    await detail.getByRole('link', { name: 'Keamanan', exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === prefix + '/users/42' && url.searchParams.get('tab') === 'security');
    if (width === 1440) {
      await page.goBack();
      await expect(detail.getByRole('heading', { name: 'Akses seluruh portal' })).toBeVisible();
      await page.goForward();
    }
    await expect(detail.getByRole('heading', { name: 'Pemulihan akses' })).toBeVisible();
    await expect(detail.getByText('Terverifikasi', { exact: true })).toBeVisible();
    await expect(detail.getByText('Belum diatur', { exact: true })).toBeVisible();
    await expect(detail.getByText('Autentikator (2FA)', { exact: true })).toBeVisible();
    const box = await detail.boundingBox();
    expect(box?.width).toBe(Math.min(width, 660));
    expect(box?.height).toBe(800);
    expect(box?.y).toBe(0);
    expect(box!.x + box!.width).toBe(width);
    if (capture) await page.screenshot({ path: capture + '/users-security-' + width + '.png', animations: 'disabled' });
    await expect(detail.getByRole('button', { name: 'Kirim email verifikasi' })).toHaveCount(0);
    if (width < 768) await detail.getByRole('button', { name: 'Tutup detail pengguna' }).click();
    else await page.keyboard.press('Escape');
    await expect(page).toHaveURL((url) => url.pathname === prefix + '/users' && url.search === '?q=Nara&lang=id');
    await expect(detail).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter', exact: true })).not.toBeFocused();
    if (width === 1440) await expect(page.getByRole('button', { name: 'Aksi untuk Nara Lestari' })).toBeFocused();
  });
}

for (const width of [320, 390, 1440]) {
test('authorized directory shortcut opens direct verification confirmation at ' + width, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 840 });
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
  let detailReads = 0;
  await page.route('**/api/v1/users/42', (route) => {
    detailReads++;
    return route.fulfill({ json: { data: member } });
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

  await page.goto(prefix + '/users?lang=en');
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
  await expect(page).toHaveURL(/\/users\?lang=en$/);
  await expect(page.getByRole('dialog', { name: 'User details' })).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Send verification email' });
  const confirmation = dialog.getByRole('group', { name: /Send a verification link/ });
  const send = confirmation.getByRole('button', { name: 'Send', exact: true });
  const cancel = confirmation.getByRole('button', { name: 'Cancel' });
  await expect(dialog.getByText(member.email)).toBeVisible();
  await expect(cancel).toBeFocused();
  await page.screenshot({ path: info.outputPath('verification-confirmation.png'), animations: 'disabled' });
  if (width === 1440) {
    await page.mouse.click(20, 20);
    await expect(dialog).toBeVisible();
  }
  await cancel.click();
  await expect(action).toBeFocused();
  expect(posts).toBe(0);
  await expect.poll(() => detailReads).toBe(2);

  await action.click();
  await shortcut.click();
  await send.click();
  await expect(page.getByText('Verification email request accepted.')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(posts).toBe(1);
  await expect.poll(() => detailReads).toBe(3);
  await expect(action).toBeFocused();

  // The Security tab still uses the same prompt and request, independently of the row shortcut.
  await action.click();
  await menu.getByRole('menuitem', { name: 'Security', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'User details' });
  const emailAction = drawer.getByRole('button', { name: 'Send verification email' });
  await emailAction.click();
  const inlineConfirmation = drawer.getByRole('group', { name: /Send a verification link/ });
  await expect(inlineConfirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await inlineConfirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(emailAction).toBeFocused();
  expect(posts).toBe(1);
});
}
