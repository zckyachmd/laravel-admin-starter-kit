import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

for (const mobile of [false, true]) {
  test.describe(mobile ? 'touch alert close' : 'desktop alert close', () => {
    if (mobile) test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test('dismisses network feedback in the same document and shows a new failure', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      let status = 503;
      await page.route('**/api/v1/auth/login', (route) => route.fulfill({ status, json: { message: 'Synthetic failure' } }));
      await page.goto(prefix + '/login?lang=' + (mobile ? 'id' : 'en'));
      const password = page.getByLabel(mobile ? 'Kata sandi' : 'Password', { exact: true });
      const login = page.getByLabel(mobile ? 'Alamat email atau nama pengguna' : 'Email address or username');
      const submit = page.getByRole('button', { name: mobile ? 'Masuk' : 'Sign in', exact: true });
      await login.fill('fixture-user');
      await password.fill('synthetic-test-password');
      await submit.click();

      const feedback = page.getByRole('alert');
      const close = feedback.getByRole('button', { name: mobile ? 'Tutup pemberitahuan' : 'Dismiss alert' });
      const firstMessage = await feedback.innerText();
      await expect(close).toHaveCSS('width', '44px');
      if (mobile) {
        await expect(close).toHaveCSS('opacity', '1');
        if (process.env.ALERT_CAPTURE_DIR) await feedback.screenshot({ path: process.env.ALERT_CAPTURE_DIR + '/alert-mobile.png' });
        await close.tap();
      } else {
        await page.mouse.move(0, 0);
        await expect(close).toHaveCSS('opacity', '0');
        const before = await feedback.boundingBox();
        await feedback.hover();
        await expect(close).toHaveCSS('opacity', '1');
        expect(await feedback.boundingBox()).toEqual(before);
        if (process.env.ALERT_CAPTURE_DIR) await feedback.screenshot({ path: process.env.ALERT_CAPTURE_DIR + '/alert-desktop-hover.png' });
        await page.mouse.move(0, 0);
        await close.focus();
        await expect(close).toHaveCSS('opacity', '1');
        await page.keyboard.press('Enter');
      }
      await expect(feedback).toHaveCount(0);
      await expect(password).toHaveValue('synthetic-test-password');
      if (!mobile) {
        expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
        const language = page.getByRole('button', { name: 'Language: English' });
        await language.click();
        await expect(feedback).toHaveCount(0);
        await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
        await expect(feedback).toBeVisible();
        await expect(feedback.getByRole('button', { name: 'Tutup pemberitahuan' })).toHaveCount(1);
      } else {
        status = 422;
        await submit.click();
        await expect(feedback).toBeVisible();
      }
      expect(await feedback.innerText()).not.toBe(firstMessage);
    });
  });
}

test('closing preferences failure leaves the same Retry available and focused', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('second-browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });

  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as { meta?: unknown };
    delete body.meta;
    await route.fulfill({ response, json: body });
  });
  let retried = false;
  await page.route('**/api/v1/account/preferences', (route) => {
    if (!retried) return route.fulfill({ status: 503 });
    return route.continue();
  });
  await page.goto(prefix + '/account?lang=en#account-appearance');
  const failure = page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Retry loading preferences' }) });
  const close = failure.getByRole('button', { name: 'Dismiss alert' });
  const retry = page.getByRole('button', { name: 'Retry loading preferences' });
  await close.focus();
  await page.keyboard.press('Enter');
  await expect(failure).toHaveCount(0);
  await expect(retry).toBeFocused();
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(failure).toHaveCount(0);
  retried = true;
  await retry.press('Enter');
  await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible();
});

test('verified email success times out longer than a toast without hiding other account content', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  const email = 'activity-browser-fixture@example.test';
  const token = 'e'.repeat(64);
  let verified = false;
  await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
    email, status: verified ? 'verified' : 'unverified', pending_email: null, pending_expired: false, can_deliver: true,
  } } }));
  await page.route('**/api/v1/account/email/confirm', (route) => {
    verified = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });

  await page.clock.install();
  await page.goto(prefix + '/account?section=profile&lang=en#verify-email=' + token);
  const warning = page.locator('.portal-account-page > [data-slot="alert"]');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('Email verified.');
  await page.clock.fastForward(6000);
  await expect(warning).toBeVisible();

  await warning.hover();
  await page.clock.fastForward(15_000);
  await expect(warning).toBeVisible();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(13_000);
  await expect(warning).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Account settings' })).toBeVisible();
});
