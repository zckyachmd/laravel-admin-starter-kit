import { expect, test } from '@playwright/test';

test('password remains the default and unconfigured controls leave no empty row', async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: 'portal', password_recovery: 'off', passkey_sign_in: false, member_invitation: false, remember_session: false } },
  }));
  await page.goto('/portal/login');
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
    json: { data: { portal_prefix: 'portal', password_recovery: 'off', passkey_sign_in: true, member_invitation: false } },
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
    await page.goto('/portal/login');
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
    await expect(page.getByRole('alert')).toHaveText('Passkey verification didn’t finish. Try again or sign in with your password.');
    await expect(page.getByRole('button', { name: 'Try passkey again' })).toBeVisible();

    await page.getByRole('button', { name: 'Use password', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeFocused();
    await expect(page.getByLabel('Email address or username')).toHaveValue('browser-fixture@example.test');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    expect(optionsRequests).toBe(1);
  } finally {
    releaseOptions();
  }
});
