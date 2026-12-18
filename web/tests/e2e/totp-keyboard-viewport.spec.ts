import { expect, test, type Page } from '../cross-app-test';

test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'wait' }); });

async function enterAccount(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable browser fixture.');
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (response.status() !== 200) return route.fulfill({ response });
    const body = await response.json();
    body.data.totp_enrollment = 'available';
    body.data.totp_backup_codes = false;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await page.goto('/account?lang=en#account-security');
}

test('mobile authenticator code remains visible inside the scroll body when the keyboard opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterAccount(page);
  await page.route('**/api/v1/account/totp-enrollment', (route) => route.fulfill({ status: 200, json: { data: {
    enrollment_id: '3dbbb35a-a7ce-43eb-9313-c39be103b05b',
    secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    expires_in: 300,
  } } }));
  await page.getByRole('button', { name: 'Set up authenticator' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Current password').fill('test-draft-password');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByRole('img', { name: 'Authenticator setup QR code' })).toBeVisible();
  const input = dialog.getByLabel('Authenticator code');
  await input.focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      offsetTop: { configurable: true, value: 96 },
      height: { configurable: true, value: 260 },
    });
    viewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('html')).toHaveAttribute('data-dialog-viewport', '');
  await expect.poll(() => input.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    const body = element.closest('[data-dialog-scroll-body]')!;
    const rect = body.getBoundingClientRect();
    return top >= Math.max(rect.top, 96) && bottom <= Math.min(rect.bottom, 356);
  })).toBe(true);
  await expect(input).toBeFocused();
  const capture = process.env.MOBILE_DIALOG_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: capture + '/totp-keyboard-390.png', clip: { x: 0, y: 96, width: 390, height: 260 } });
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, 'offsetTop');
    Reflect.deleteProperty(viewport, 'height');
    viewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('html')).not.toHaveAttribute('data-dialog-viewport');
  await input.fill('123456');
  await expect(input).toHaveValue('123456');
});

test('mobile sign-out confirmation gives the action buttons 20px of separation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterAccount(page);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('dialog', { name: 'Account menu' }).getByRole('button', { name: 'Sign out' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Sign out of Portal?' });
  const copy = confirmation.locator('.portal-signout-description');
  await expect(copy).toHaveCSS('margin-bottom', '20px');
  const capture = process.env.MOBILE_DIALOG_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: capture + '/confirm-signout-390.png' });
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirmation).toBeHidden();
});
