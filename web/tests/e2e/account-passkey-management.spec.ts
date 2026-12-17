import { expect, test } from '../cross-app-test';

for (const width of [320, 1440]) test(`account passkey management separates list and add at ${width}px`, async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable browser fixture.');
  await page.setViewportSize({ width, height: 750 });
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (response.status() !== 200) return route.fulfill({ response });
    const body = await response.json();
    body.data.passkeys_available = true;
    await route.fulfill({ response, json: body });
  });
  await page.route('**/api/v1/account/passkeys', (route) => route.fulfill({ json: { data: [
    { id: 1, name: 'Work laptop' },
  ] } }));
  await page.route('**/api/v1/account/passkeys/enrollment-options', (route) =>
    route.fulfill({ status: 422, json: { errors: { password: ['Invalid password'] } } }));
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible({ timeout: 15_000 });
  await page.goto('/account?lang=en#account-security');
  const trigger = page.getByRole('button', { name: 'Manage passkeys' });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Work laptop')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Check a passkey' })).toHaveCount(0);
  await expect(dialog.getByRole('textbox', { name: 'Passkey name' })).toHaveCount(0);
  const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
  if (capture) await dialog.screenshot({ path: `${capture}/kelola-passkey-${width}.png` });
  const add = dialog.getByRole('button', { name: 'Add passkey' });
  if (width === 320) expect((await add.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await add.click();
  const name = dialog.getByRole('textbox', { name: 'Passkey name' });
  await expect(name).toBeFocused();
  if (capture) await dialog.screenshot({ path: `${capture}/tambah-passkey-${width}.png` });
  await expect(dialog.getByText('Work laptop', { exact: true })).toHaveCount(0);
  await name.fill('New laptop');
  await dialog.getByLabel('Current password', { exact: true }).fill('not-the-password');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Check your current password and try again.');
  await expect(name).toHaveValue('New laptop');
  await expect(dialog.getByLabel('Current password', { exact: true })).toBeEmpty();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(add).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.unrouteAll({ behavior: 'wait' });
});

test('the passkey handoff lets a credential provider take focus only while it handles the request', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable browser fixture.');
  await page.addInitScript(() => {
    Object.defineProperty(navigator.credentials, 'create', { value: ({ signal }: CredentialCreationOptions) =>
      new Promise((_resolve, reject) => {
        const control = document.createElement('button');
        control.setAttribute('data-testid', 'credential-provider');
        control.textContent = 'Synthetic credential provider';
        control.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483647';
        document.body.append(control);
        control.focus();
        const close = () => {
          control.remove();
          reject(new DOMException('Provider completed without a credential', 'NotAllowedError'));
        };
        control.addEventListener('click', close, { once: true });
        signal?.addEventListener('abort', close, { once: true });
      }) });
  });
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (response.status() !== 200) return route.fulfill({ response });
    const body = await response.json();
    body.data.passkeys_available = true;
    await route.fulfill({ response, json: body });
  });
  await page.route('**/api/v1/account/passkeys', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/account/passkeys/enrollment-options', (route) => route.fulfill({ json: { options: {
    challenge: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    user: { id: 'YQ', name: 'fixture@example.test', displayName: 'Browser Fixture' },
    rp: { name: 'Fixture', id: '127.0.0.1' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'required' },
  } } }));
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await page.goto('/account?lang=en#account-security');
  const trigger = page.getByRole('button', { name: 'Manage passkeys' });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add passkey' }).click();
  await dialog.getByRole('textbox', { name: 'Passkey name' }).fill('Browser fixture');
  await dialog.getByLabel('Current password', { exact: true }).fill('disposable-fixture-only');
  await dialog.getByRole('button', { name: 'Continue' }).click();
  const provider = page.getByTestId('credential-provider');
  await expect(provider).toBeFocused({ timeout: 2500 });
  await expect(dialog.getByRole('status')).toBeVisible();
  await provider.click();
  await expect(dialog.getByRole('alert')).toHaveText('The browser request was canceled or expired.');
  await page.evaluate(() => document.querySelector<HTMLElement>('.account-tabs a')?.focus());
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
