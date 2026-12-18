import { expect, test } from '../cross-app-test';

test('password remains the default and unconfigured controls leave no empty row', async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: '', password_recovery: 'off', passkey_sign_in: false, remember_session: false } },
  }));
  await page.goto('/login');
  const identifier = page.getByLabel('Email address or username');
  const password = page.getByLabel('Password', { exact: true });
  await expect(identifier).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with a passkey' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Remember me' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(identifier).toBeFocused();
  await expect(identifier).toHaveAccessibleDescription('Enter your email address or username.');
  await identifier.fill('browser-fixture@example.test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(password).toBeFocused();
  await expect(password).toHaveAccessibleDescription('Enter your password.');
});

test('passkey choice waits for a second action and cancelled verification falls back to password', async ({ page }) => {
  await page.addInitScript(() => {
    // Simulate only the browser prompt outcome; no credential is created or accepted.
    Object.defineProperty(navigator.credentials, 'get', { value: () => new Promise((_, reject) => {
      window.addEventListener('end-test-passkey', () => reject(new DOMException('Prompt ended', 'NotAllowedError')), { once: true });
    }) });
  });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: '', password_recovery: 'off', passkey_sign_in: true } },
  }));

  let optionsRequests = 0;
  let releaseOptions: () => void = () => undefined;
  const optionsGate = new Promise<void>((resolve) => { releaseOptions = resolve; });
  await page.route('**/api/v1/auth/passkey-sign-in-options', async (route) => {
    optionsRequests++;
    await optionsGate;
    await route.fulfill({ json: { options: { challenge: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } } });
  });

  try {
    await page.goto('/login');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill('synthetic-not-a-credential');
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in with a passkey' })).toBeFocused();
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
    expect(optionsRequests).toBe(0);

    await page.getByRole('button', { name: 'Continue with passkey' }).click();
    await expect(page.getByRole('status')).toHaveText('Preparing passkey sign-in…');
    releaseOptions();
    await expect(page.getByRole('status')).toHaveText('Waiting for your browser or device…');
    await page.evaluate(() => window.dispatchEvent(new Event('end-test-passkey')));
    await expect(page.getByRole('alert')).toHaveText('Couldn’t sign in with a passkey. Try again, or use your password and an authenticator code if prompted.');
    await expect(page.getByRole('button', { name: 'Try passkey again' })).toBeVisible();

    const back = page.getByRole('button', { name: 'Use password', exact: true });
    await back.hover();
    await expect(back).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(back).toHaveCSS('height', '44px');
    await expect(back.locator('span')).toHaveCSS('text-decoration-line', 'underline');
    if (process.env.AUTH_CAPTURE_DIR) await page.screenshot({ path: `${process.env.AUTH_CAPTURE_DIR}/passkey-back-hover-en.png` });
    await back.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeFocused();
    await expect(page.getByLabel('Email address or username')).toHaveValue('browser-fixture@example.test');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    expect(optionsRequests).toBe(1);
  } finally {
    releaseOptions();
  }
});

test('passkey options 429 shows one Sonner without requesting a device or retrying', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.credentials, 'get', { value: () => {
      document.documentElement.dataset.unexpectedDevicePrompt = 'true';
      throw new Error('Unexpected credential prompt after rate limit');
    } });
  });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: '', password_recovery: 'off', passkey_sign_in: true } },
  }));
  let attempts = 0;
  await page.route('**/api/v1/auth/passkey-sign-in-options', (route) => {
    attempts++;
    return route.fulfill({ status: 429, headers: { 'Retry-After': '1' } });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
  const submit = page.getByRole('button', { name: 'Continue with passkey' });
  await submit.click();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText('Too many attempts. Wait a moment before trying again.');
  await expect(page.locator('main [role=alert]')).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(1);
  await expect(page.locator('html')).not.toHaveAttribute('data-unexpected-device-prompt');
});

test('password and passkey actions have equal 44px targets in English and Indonesian', async ({ browser, baseURL }) => {
  test.setTimeout(65_000);
  for (const width of [320, 390, 768, 1440]) {
    const touch = width < 1440;
    const locale = width === 320 || width === 768 ? 'id' : 'en';
    const context = await browser.newContext({
      baseURL, viewport: { width, height: 900 }, isMobile: touch, hasTouch: touch,
      colorScheme: locale === 'id' ? 'dark' : 'light', reducedMotion: 'reduce',
    });
    try {
      const page = await context.newPage();
      await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
        json: { data: { portal_prefix: '', password_recovery: 'off', passkey_sign_in: true } },
      }));
      await page.goto('/login?lang=' + locale);
      const primary = page.getByRole('button', { name: locale === 'id' ? 'Masuk' : 'Sign in', exact: true });
      const alternate = page.getByRole('button', { name: locale === 'id' ? 'Masuk dengan passkey' : 'Sign in with a passkey', exact: true });
      await expect(alternate).toBeVisible();
      const primaryRect = (await primary.boundingBox())!;
      const alternateRect = (await alternate.boundingBox())!;
      expect(primaryRect.height).toBe(44);
      expect(alternateRect.height).toBe(primaryRect.height);
      expect(alternateRect.width).toBe(primaryRect.width);
      expect(await primary.evaluate((button) => getComputedStyle(button).backgroundColor))
        .not.toBe(await alternate.evaluate((button) => getComputedStyle(button).backgroundColor));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (process.env.AUTH_CAPTURE_DIR) {
        await page.screenshot({ path: process.env.AUTH_CAPTURE_DIR + '/sign-in-' + width + '-' + locale + '.png' });
      }
    } finally {
      await context.close();
    }
  }
});
