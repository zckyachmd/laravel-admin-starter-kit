import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '../cross-app-test';

test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'wait' }); });

const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const enrollmentId = '3dbbb35a-a7ce-43eb-9313-c39be103b05b';
const codes = Array.from({ length: 8 }, (_, index) => 'demoonly00-demo00000' + index);

async function enterAccount(page: Page, mode: 'enrollment' | 'rotation' = 'enrollment') {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable browser fixture.');
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (response.status() !== 200) return route.fulfill({ response });
    const body = await response.json();
    body.data.totp_enrollment = mode === 'enrollment' ? 'available' : 'enrolled';
    body.data.totp_backup_codes = mode === 'rotation';
    await route.fulfill({ response, json: body });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await page.goto('/account?lang=en#account-security');
}

test('mobile account setup copies only on confirmation and explicitly activates after saving', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 });
  await page.addInitScript(() => {
    const clipboard = {
      writeText: async (value: string) => {
        if (!document.body.hasAttribute('data-clipboard-allowed')) throw new Error('Clipboard denied');
        document.body.dataset.clipboardProof = value.length.toString();
      },
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  });
  await enterAccount(page);
  await page.route('**/api/v1/account/totp-enrollment', (route) =>
    route.fulfill({ status: 200, json: { data: { enrollment_id: enrollmentId, secret, expires_in: 300 } } }));
  let verifies = 0;
  await page.route('**/api/v1/account/totp-enrollment/verify', async (route) => {
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({ enrollment_id: enrollmentId });
    verifies++;
    if (verifies === 1) return route.fulfill({ status: 422, json: { message: 'Invalid code' } });
    expect(payload.code).toBe('222222');
    return route.fulfill({ status: 200, json: { data: { codes } } });
  });
  let commits = 0;
  await page.route('**/api/v1/account/totp-enrollment/confirm', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ enrollment_id: enrollmentId, backup_codes_saved: true });
    commits++;
    await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
  });

  await page.getByRole('button', { name: 'Set up authenticator' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('link', { name: 'View app: Google Authenticator' })).toBeVisible();
  await expect(dialog.getByLabel('Current password')).toBeFocused();
  await dialog.getByLabel('Current password').fill('test-draft-password');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  const qr = dialog.getByRole('img', { name: 'Authenticator setup QR code' });
  await expect(qr).toHaveAttribute('src', /^data:image\/png;base64,iVBOR/);
  const [qrDownload] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download QR' }).click()]);
  expect(qrDownload.suggestedFilename()).toBe('authenticator-setup.png');
  expect((await readFile((await qrDownload.path())!)).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const normal = (await qr.boundingBox())!.width;
  await dialog.getByRole('button', { name: 'Enlarge QR' }).click();
  expect((await qr.boundingBox())!.width).toBeGreaterThan(normal);
  await dialog.getByRole('button', { name: 'Back' }).click();
  await dialog.getByRole('button', { name: 'Use setup key' }).click();
  const setupKey = dialog.locator('.totp-key-field');
  await expect(setupKey.getByText(secret, { exact: true })).toBeVisible();
  await expect(qr).toHaveCount(0);
  const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
  if (capture) await setupKey.locator('..').screenshot({ path: `${capture}/2fa-salin-kunci.png`, animations: 'disabled' });
  await setupKey.getByRole('button', { name: 'Copy key' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Could not copy');
  await expect(dialog.getByRole('button', { name: 'Copied' })).toHaveCount(0);
  await page.evaluate(() => document.body.setAttribute('data-clipboard-allowed', ''));
  await dialog.getByRole('button', { name: 'Copy key' }).click();
  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-clipboard-proof', String(secret.length));

  if (capture) await page.screenshot({ path: `${capture}/2fa-kunci-teks-390.png`, animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Show QR' }).click();
  await expect(qr).toBeVisible();
  await expect(dialog.getByText(secret, { exact: true })).toHaveCount(0);

  const input = dialog.getByLabel('Authenticator code');
  const otp = dialog.locator('.totp-otp');
  const slot = otp.locator('.totp-otp-slots span').first();
  await expect(slot).toHaveCSS('border-top-color', 'rgb(133, 139, 151)');
  expect(await otp.locator('.totp-otp-slots').evaluate((element) => {
    const slots = [...element.children].map((cell) => cell.getBoundingClientRect());
    const [first, second, third, fourth] = slots;
    return getComputedStyle(element, '::before').content === '"-"'
      && slots.length === 6 && first && second && third && fourth
      && third.y === fourth.y
      && fourth.left - third.right > second.left - first.right;
  })).toBe(true);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(async () => {
      const box = (await otp.boundingBox())!;
      const field = (await otp.locator('..').boundingBox())!;
      const visibleSlot = (await slot.boundingBox())!;
      return Math.abs(box.width - field.width) <= 1 && visibleSlot.height >= 52 && visibleSlot.height <= 60;
    }).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 650 });
  // Simulate a browser extension filling the real field.
  await input.scrollIntoViewIfNeeded();
  await input.focus();
  expect(await input.evaluate((element) => {
    const active = element.parentElement?.querySelector('[data-current="true"]');
    const inactive = element.parentElement?.querySelector('[data-current="false"]');
    return Boolean(active && inactive
      && getComputedStyle(element).outlineStyle === 'none'
      && getComputedStyle(active).outlineStyle === 'solid'
      && getComputedStyle(active).outlineWidth === '2px'
      && getComputedStyle(inactive).outlineStyle === 'none'
      && getComputedStyle(active).backgroundColor !== getComputedStyle(inactive).backgroundColor);
  })).toBe(true);
  await input.evaluate((element, code) => {
    const rect = element.getBoundingClientRect();
    if (getComputedStyle(element).opacity !== '1'
        || document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) !== element) {
      throw new Error('OTP field is hidden from the autofill provider');
    }
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, code);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, '111 111');
  await dialog.getByRole('button', { name: 'Verify code' }).click();
  await expect(dialog.getByRole('alert')).toContainText('That code didn’t match');
  await input.fill('222222');
  await dialog.getByRole('button', { name: 'Verify code' }).click();

  await expect(dialog).toHaveAccessibleName('Save your new backup codes');
  await expect(dialog.locator('.totp-steps')).toHaveCount(0);
  await expect(dialog.getByText('Save these codes before activating', { exact: true })).toBeVisible();
  const activate = dialog.getByRole('button', { name: 'Activate 2FA' });
  if (capture) {
    await page.setViewportSize({ width: 390, height: 844 });
    await dialog.screenshot({ path: `${capture}/backup-codes-activation-390.png`, animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 650 });
  }
  await expect(activate).toBeDisabled();
  await expect(dialog.getByText(secret, { exact: true })).toHaveCount(0);
  const [backupDownload] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download .txt' }).click()]);
  expect(backupDownload.suggestedFilename()).toMatch(/^backup-codes-\d{4}-\d{2}-\d{2}\.txt$/);
  expect(await readFile((await backupDownload.path())!, 'utf8')).toMatch(/Account: .*browser-fixture@example\.test/);
  await expect(activate).toBeEnabled();
  expect(commits).toBe(0);
  await activate.click();
  await expect(dialog.getByText('2FA activation not confirmed', { exact: true })).toBeVisible();
  expect(commits).toBe(1);
  await expect(activate).toBeEnabled();
  const bounds = await activate.boundingBox();
  expect(bounds && bounds.y + bounds.height).toBeLessThanOrEqual(650);
});

test('desktop rotation uses password only and explains immediate invalidation', async ({ page }) => {
  await enterAccount(page, 'rotation');
  await page.route('**/api/v1/account/totp-recovery-codes', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ password: 'test-rotation-password' });
    await route.fulfill({ status: 200, json: { data: { codes } } });
  });
  const method = page.getByRole('region', { name: 'Authenticator app' });
  const heading = method.getByRole('heading', { name: 'Authenticator app' });
  const activeStatus = method.locator('.account-method-status');
  await expect(activeStatus).toHaveText('Active');
  const titleRect = (await heading.boundingBox())!;
  const statusRect = (await activeStatus.boundingBox())!;
  expect(Math.abs(titleRect.y + titleRect.height / 2 - statusRect.y - statusRect.height / 2)).toBeLessThan(1);
  const launch = method.getByRole('button', { name: 'Manage 2FA' });
  await expect(method.getByRole('button')).toHaveCount(1);
  const passwordRow = page.getByRole('button', { name: 'Change password' }).locator('..');
  const methodSize = (await method.boundingBox())!;
  const passwordSize = (await passwordRow.boundingBox())!;
  expect(Math.abs(methodSize.height - passwordSize.height)).toBeLessThan(2);
  const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: `${capture}/totp-active-compact.png`, animations: 'disabled' });
  await launch.press('ArrowDown');
  const regenerate = page.getByRole('group', { name: 'Manage 2FA' }).getByRole('button', { name: 'Regenerate backup codes' });
  await expect(regenerate).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await regenerate.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText('Old codes will stop working immediately');
  await expect(dialog.getByLabel('Authenticator code')).toHaveCount(0);
  await expect(dialog.getByLabel('Current password')).toBeFocused();
  const rootFontSize = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await expect(dialog).toHaveCSS('width', `${35 * rootFontSize}px`);
  await dialog.getByLabel('Current password').fill('test-rotation-password');
  await dialog.getByRole('button', { name: 'Create new codes' }).click();
  await expect(dialog).toHaveAccessibleName('Save your new backup codes');
  await expect(dialog.locator('.totp-steps')).toHaveCount(0);
  await expect(dialog.getByRole('alert')).toContainText('Old codes no longer work');
  await expect(dialog.getByRole('list', { name: 'Save backup codes' }).getByRole('listitem')).toHaveCount(8);
  if (capture) {
    await dialog.screenshot({ path: `${capture}/backup-codes-rotation.png`, animations: 'disabled' });
    const original = page.viewportSize()!;
    await page.setViewportSize({ width: 390, height: 844 });
    await dialog.screenshot({ path: `${capture}/backup-codes-rotation-390.png`, animations: 'disabled' });
    await page.setViewportSize(original);
  }
  await expect(dialog.getByText(codes[0]!, { exact: true })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download .txt' }).click()]);
  const content = await readFile((await download.path())!, 'utf8');
  expect(content).toContain('browser-fixture@example.test');
  expect(content).toContain('Generated on:');
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } }); });
  await dialog.getByRole('button', { name: 'Copy codes' }).click();
  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(dialog.getByText('Codes copied. Keep them somewhere safe.')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(launch).toBeFocused();
  await expect(page.getByText(codes[0]!, { exact: true })).toHaveCount(0);
});

test('turning off 2FA asks for the current password only and keeps Account open on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await enterAccount(page, 'rotation');
  let requests = 0;
  await page.route('**/api/v1/account/totp', (route) => {
    expect(route.request().method()).toBe('DELETE');
    expect(route.request().postDataJSON()).toEqual({ password: 'test-confirmation-password' });
    requests++;
    return route.fulfill({ status: 204 });
  });
  const method = page.getByRole('region', { name: 'Authenticator app' });
  const manage = method.getByRole('button', { name: 'Manage 2FA' });
  await expect(method.getByRole('button')).toHaveCount(1);
  await manage.press('ArrowDown');
  const options = page.getByRole('group', { name: 'Manage 2FA' });
  await expect(options.getByRole('button', { name: 'Turn off 2FA' })).toBeVisible();
  await expect(options.getByRole('button', { name: 'Regenerate backup codes' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const anchor = (await manage.boundingBox())!;
  const menu = (await options.boundingBox())!;
  expect(Math.abs(anchor.x - menu.x)).toBeLessThan(1);
  expect(menu.x).toBeGreaterThanOrEqual(8);
  expect(menu.x + menu.width).toBeLessThanOrEqual(312);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const wideAnchor = (await manage.boundingBox())!;
    const wideMenu = (await options.boundingBox())!;
    expect(Math.abs(wideAnchor.x + wideAnchor.width - wideMenu.x - wideMenu.width)).toBeLessThan(1);
    expect(wideMenu.x).toBeGreaterThanOrEqual(8);
    expect(wideMenu.x + wideMenu.width).toBeLessThanOrEqual(width - 8);
  }
  const compactViewport = { width: 320, height: 680 };
  await page.setViewportSize(compactViewport);
  await page.keyboard.press('Escape');
  await expect(manage).toBeFocused();
  await manage.click();
  await options.getByRole('button', { name: 'Turn off 2FA' }).click();
  const dialog = page.getByRole('dialog', { name: 'Turn off 2FA' });
  await expect(dialog.getByLabel('Authenticator code')).toHaveCount(0);
  await expect(dialog.getByLabel('Current password')).toBeFocused();
  expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(compactViewport.width - 16);
  await page.setViewportSize({ width: 1440, height: 900 });
  const rootFontSize = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await expect(dialog).toHaveCSS('width', `${32 * rootFontSize}px`);
  await page.setViewportSize(compactViewport);
  expect(requests).toBe(0);
  await dialog.getByLabel('Current password').fill('test-confirmation-password');
  await dialog.getByRole('button', { name: 'Turn off 2FA' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sign-in methods' })).toBeVisible();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Two-factor authentication is off.');
  expect(requests).toBe(1);
});
