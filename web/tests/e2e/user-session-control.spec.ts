import { expect, test, type Page } from '../cross-app-test';

const user = {
  id: 42, name: 'Fixture Member', email: 'member@example.test', is_admin: false, is_disabled: false,
  security: { email_verified: true, passkey_configured: true, passkey_count: 2, totp_configured: true },
};

async function fixtures(page: Page) {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: 7, name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'system' } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [user], meta: { current_page: 1, last_page: 1, total: 1, per_page: 25, can_change_status: false,
      stats: { total: 1, active: 1, disabled: 0, requires_setup: 0 } },
  } }));
  await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ status: 403 }));
}

test('detail Security shows passkey count and requires explicit actor proof before ending sessions', async ({ page }) => {
  await fixtures(page);
  let writes = 0;
  await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: { data: { ...user,
    session_control: { can_end_all: true, requires_totp: true, active_sessions: writes ? 0 : 2 } } } }));

  await page.route('**/api/v1/users/42/sessions/end-all', (route) => {
    writes++;
    const request = route.request();
    expect(request.headers()['x-expected-account']).toBe('7');
    expect(request.headers()['x-xsrf-token']).toBeTruthy();
    expect(request.headers()['content-type']).toContain('application/json');
    expect(Object.keys(request.postDataJSON()).sort()).toEqual(['password', 'reason', 'totp_code']);
    expect(request.postDataJSON().reason).toBe('Confirmed service request');
    return route.fulfill({ json: { data: { sessions_ended: 2 } } });
  });

  await page.goto('/users/42?lang=en&tab=security');
  await expect(page.getByText('2 registered', { exact: true })).toBeVisible();
  const sessions = page.getByRole('region', { name: 'Sessions', exact: true });
  await expect(sessions.getByText('2 active sessions', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'End all sessions' }).click();
  const confirm = page.getByRole('dialog', { name: 'End all sessions?' });
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(confirm.getByText(/password, passkeys and authenticator settings stay unchanged/i)).toBeVisible();
  expect(writes).toBe(0);
  await confirm.getByLabel('Your current password').fill('disposable fixture proof');
  await confirm.getByLabel('Your authenticator code').fill('123456');
  await confirm.getByLabel('Reason (optional)').fill('Confirmed service request');
  await confirm.getByRole('button', { name: 'End all sessions' }).click();
  await expect(page.getByText('Sessions ended: 2')).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await expect(sessions.getByText('No active sessions', { exact: true })).toBeVisible();
  expect(writes).toBe(1);
});

test('row action is projected per open, then opens confirmation directly and does not replay a 409', async ({ page }) => {
  await fixtures(page);
  let eligible = false;
  await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: { data: { ...user,
    session_control: { can_end_all: eligible, requires_totp: false, active_sessions: eligible ? 1 : null } } } }));
  let writes = 0;
  await page.route('**/api/v1/users/42/sessions/end-all', (route) => {
    writes++;
    expect(Object.keys(route.request().postDataJSON())).toEqual(['password']);
    return route.fulfill({ status: 409 });
  });
  await page.goto('/users?lang=en');
  const action = page.getByRole('button', { name: 'Actions for Fixture Member' });
  const response = page.waitForResponse((reply) => new URL(reply.url()).pathname === '/api/v1/users/42');
  await action.click();
  await response;
  await expect(page.getByRole('menuitem', { name: 'End all sessions' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  eligible = true;
  await action.click();
  await page.getByRole('menuitem', { name: 'End all sessions' }).click();
  await expect(page).toHaveURL(/\/users\?lang=en$/);
  const confirm = page.getByRole('dialog', { name: 'End all sessions?' });
  await expect(confirm.getByLabel('Your authenticator code')).toHaveCount(0);
  await confirm.getByLabel('Your current password').fill('disposable fixture proof');
  await confirm.getByRole('button', { name: 'End all sessions' }).click();
  await expect(confirm.getByRole('alert')).toContainText('active account changed');
  await expect(confirm.getByLabel('Your current password')).toHaveValue('');
  await expect(confirm.getByRole('button', { name: 'End all sessions' })).toBeDisabled();
  expect(writes).toBe(1);
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(action).toBeFocused();
});


test('Security drawer exposes only available recovery actions and never starts recovery on opening the dialog', async ({ page }) => {
  await fixtures(page);
  await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: { data: user } }));
  await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ json: { data: {
    can_resend_verification: false, can_disable_passkeys: true, can_disable_totp: false,
  } } }));
  let starts = 0;
  await page.route('**/api/v1/users/42/security-recovery/requests', (route) => {
    starts++;
    expect(route.request().postDataJSON()).toEqual({ factor: 'passkeys', reason: 'Support case.' });
    return route.fulfill({ status: 202, json: { data: {
      id: '12345678-1234-4234-8234-123456789abc', factor: 'passkeys', approved: false, expires_at: '2099-01-01T12:00:00Z',
    } } });
  });
  await page.route('**/api/v1/users/42/security-recovery/requests/12345678-1234-4234-8234-123456789abc/passkeys', (route) => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ status: 409 });
  });
  await page.goto('/users/42?lang=en&tab=security');
  await page.getByRole('button', { name: 'Recover passkey sign-in' }).click();
  await expect(page.getByRole('button', { name: 'Recover 2FA' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'End all sessions' })).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Request passkey recovery?' });
  await expect(dialog).toBeVisible();
  expect(starts).toBe(0);
  await expect(dialog.getByText(/Nothing is removed now/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByLabel('Reason (optional)').fill('Support case.');
  await dialog.getByRole('button', { name: 'Request approval' }).click();
  await expect(page.getByRole('dialog', { name: 'Sign-in recovery' }).getByText('Waiting for the account owner to approve.')).toBeVisible();
  await page.getByRole('button', { name: 'Check approval' }).click();
  const restarted = page.getByRole('dialog', { name: 'Request passkey recovery?' });
  await expect(restarted.getByRole('alert')).toContainText('confirm a new request');
  await expect(restarted.getByRole('button', { name: 'Request approval' })).toBeVisible();
  expect(starts).toBe(1);
});


test('authorized session section distinguishes unavailable count from zero without suggesting an unavailable write', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await fixtures(page);
  await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: { data: { ...user,
    session_control: { can_end_all: true, requires_totp: false, active_sessions: null } } } }));
  await page.goto('/users/42?lang=en&tab=security');
  const sessions = page.getByRole('region', { name: 'Sessions', exact: true });
  await expect(sessions.getByText('Active session count unavailable')).toBeVisible();
  await expect(sessions.getByText('No active sessions')).toHaveCount(0);
  await expect(sessions.getByRole('button', { name: 'End all sessions' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('320px Security uses the localized authenticator confirmation without removing it', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await fixtures(page);
  await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: { data: { ...user,
    session_control: { can_end_all: false, requires_totp: false, active_sessions: null } } } }));
  await page.route('**/api/v1/users/42/security-recovery', (route) => route.fulfill({ json: { data: {
    can_resend_verification: true, can_disable_passkeys: false, can_disable_totp: true,
  } } }));
  let starts = 0;
  let removals = 0;
  await page.route('**/api/v1/users/42/security-recovery/requests', (route) => {
    starts++;
    expect(route.request().postDataJSON()).toEqual({ factor: 'totp' });
    return route.fulfill({ status: 202, json: { data: {
      id: '12345678-1234-4234-8234-123456789abc', factor: 'totp', approved: false, expires_at: '2099-01-01T12:00:00Z',
    } } });
  });
  await page.route('**/api/v1/users/42/security-recovery/disable-totp', async (route) => {
    removals++;
    await route.abort();
  });

  await page.goto('/users/42?lang=id&tab=security');
  const action = page.getByRole('button', { name: 'Pulihkan 2FA' });
  await expect(action).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kirim verifikasi' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Sesi', exact: true })).toHaveCount(0);
  await action.click();
  const confirm = page.getByRole('dialog', { name: 'Minta pemulihan autentikator?' });
  await expect(confirm.getByRole('button', { name: 'Batal' })).toBeFocused();
  await expect(confirm.getByText(/Belum ada metode yang dihapus/)).toBeVisible();
  await expect(confirm.getByLabel('Alasan (opsional)')).toBeVisible();
  const bounds = await confirm.boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(8);
  expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(312);
  await page.screenshot({ path: info.outputPath('confirm-totp-320.png'), animations: 'disabled' });
  expect(starts).toBe(0);
  await confirm.getByRole('button', { name: 'Minta persetujuan' }).click();
  await expect(page.getByText('Menunggu persetujuan pemilik akun.')).toBeVisible();
  expect(starts).toBe(1);
  expect(removals).toBe(0);
});

for (const width of [320, 390, 1440]) {
  test(`R11 Security matches the action states and confirmations at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 780 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await fixtures(page);

    const base = { email_verified: false, passkey_configured: false, passkey_count: 0, totp_configured: false };
    const states = [
      { id: 43, label: 'unverified', name: 'Maya Santoso', email: 'maya@example.test', security: base, active_sessions: 0 },
      { id: 44, label: 'disabled', name: 'Dea Prameswari', email: 'dea@example.test', security: { ...base, email_verified: true }, active_sessions: null },
      { id: 45, label: 'assisted', name: 'Ari Wijaya', email: 'ari@example.test', security: { ...user.security, passkey_count: 1 }, active_sessions: 2 },
    ];
    await page.route(/\/api\/v1\/users\/(43|44|45)$/, (route) => {
      const state = states.find(({ id }) => route.request().url().endsWith('/' + id))!;
      return route.fulfill({ json: { data: {
        ...user, id: state.id, name: state.name, email: state.email, is_disabled: state.id === 44, security: state.security,
        session_control: { can_end_all: state.id !== 44, requires_totp: state.id === 45, active_sessions: state.active_sessions },
      } } });
    });
    await page.route(/\/api\/v1\/users\/(43|44|45)\/security-recovery$/, (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ json: { data: {
        can_resend_verification: path.includes('/43/'),
        can_disable_passkeys: path.includes('/45/'), can_disable_totp: path.includes('/45/'),
      } } });
    });
    let writes = 0;
    await page.route(/\/(security-recovery\/(requests|resend-verification)|sessions\/end-all)$/, (route) => {
      writes++;
      return route.fulfill({ status: 500 });
    });
    for (const state of states) {
      await page.goto(`/users/${state.id}?lang=en&tab=security`);
      const drawer = page.getByRole('dialog', { name: 'User details' });
      await expect(drawer.getByRole('heading', { name: 'Sign-in methods' })).toBeVisible();
      const hint = drawer.getByText(/Account owner approval is required/);
      await expect(hint).toHaveCount(state.id === 45 ? 1 : 0);
      await expect(drawer.getByText(state.id === 43 ? 'No active sessions' : state.id === 44
        ? 'Active session count unavailable' : '2 active sessions', { exact: true })).toBeVisible();
      const actions: [string, string][] = state.id === 43 ? [['Send verification', 'Send verification email?']] : state.id === 45 ? [
        ['Recover passkey sign-in', 'Request passkey recovery?'],
        ['Recover 2FA', 'Request authenticator recovery?'],
        ['End all sessions', 'End all sessions?'],
      ] : [];
      for (const title of ['Send verification', 'Recover passkey sign-in', 'Recover 2FA', 'End all sessions']) {
        await expect(drawer.getByRole('button', { name: title, exact: true })).toHaveCount(actions.some(([action]) => action === title) ? 1 : 0);
      }
      await page.screenshot({ path: info.outputPath(state.label + '.png'), animations: 'disabled' });
      for (const [index, [name, title]] of actions.entries()) {
        const button = drawer.getByRole('button', { name, exact: true });
        await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
        const hitArea = (await button.boundingBox())!;
        const capsule = (await button.locator('.security-row-action-label').boundingBox())!;
        expect(hitArea.height).toBeGreaterThanOrEqual(width <= 720 ? 44 : 36);
        expect(capsule.height).toBeLessThanOrEqual(32);
        expect(capsule.height).toBeLessThan(hitArea.height);
        expect(capsule.width).toBeLessThanOrEqual(166);
        if (name === 'Send verification') await expect(button).toHaveText(name);
        await button.click();
        const dialog = page.getByRole('dialog', { name: title, exact: true });
        await expect(dialog.getByText('What happens')).toBeVisible();
        await expect(dialog.getByText(state.name + ' · ' + state.email)).toBeVisible();
        await expect(dialog.getByLabel('Reason (optional)')).toBeVisible();
        if (name === 'Send verification') {
          await expect(dialog.getByRole('button', { name, exact: true })).toBeVisible();
        }
        const confirm = dialog.getByRole('button', { name: 'Cancel' });
        await expect(confirm).toBeFocused();
        if (name === 'End all sessions') {
          await expect(dialog.getByLabel('Your current password')).toBeVisible();
          await expect(dialog.getByLabel('Your authenticator code')).toBeVisible();
        }
        expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        await page.screenshot({ path: info.outputPath(state.label + '-confirm-' + index + '.png'), animations: 'disabled' });
        await confirm.click();
        await expect(button).toBeFocused();
      }
    }
    expect(writes).toBe(0);
  });
}
