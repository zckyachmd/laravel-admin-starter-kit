import { expect, test } from '../cross-app-test';

test('normal sign-in tabs follow the language picker with and without a language query', async ({ context, page }) => {
  const sibling = await context.newPage();
  const explicit = await context.newPage();
  await Promise.all([page, sibling, explicit].map((tab) => tab.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })));
  await Promise.all([page.goto('/login'), sibling.goto('/login'), explicit.goto('/login?lang=en')]);
  await sibling.getByLabel('Email address or username').fill('retained-input');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(sibling.locator('.auth-theme')).toHaveAttribute('data-auth-theme', 'dark');
  await expect(explicit.locator('.auth-theme')).toHaveAttribute('data-auth-theme', 'dark');

  await page.getByRole('button', { name: 'Language: English' }).click();
  await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
  await expect(sibling.getByLabel('Alamat email atau nama pengguna')).toHaveValue('retained-input');
  await expect(explicit.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
  await expect(explicit).toHaveURL(/\/login\?lang=id$/);
  await expect(sibling).toHaveURL(/\/login$/);
});

test('confirmed account saves revalidate sibling tabs with their own expected account', async ({ context, page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
  await page.goto('/account#account-appearance');

  const sibling = await context.newPage();
  await sibling.goto('/dashboard?lang=en&keep=1#example');
  const siblingTheme = sibling.locator('html');
  const appearance = page.locator('button.portal-shell-theme');
  await expect(appearance).toBeEnabled();
  await expect(siblingTheme).toHaveAttribute('data-app-theme', /light|dark|system/);
  const before = await siblingTheme.getAttribute('data-app-theme');
  const expectedTheme = before === 'dark' ? 'light' : 'dark';
  const isPreferences = (url: string) => new URL(url).pathname === '/api/v1/account/preferences';
  const request = sibling.waitForRequest((req) => req.method() === 'GET' && isPreferences(req.url()));
  const persisted = page.waitForResponse((res) => res.request().method() === 'PUT' && isPreferences(res.url()));
  await appearance.click();
  const write = await persisted;
  expect(write.ok()).toBe(true);
  const actor = write.request().headers()['x-expected-account'];
  expect(actor).toMatch(/^\d+$/);
  expect((await request).headers()['x-expected-account']).toBe(actor);
  await expect(siblingTheme).toHaveAttribute('data-app-theme', expectedTheme);

  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Bahasa Indonesia', exact: true }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(siblingTheme).toHaveAttribute('lang', 'id');
  await expect(sibling).toHaveURL(/\/dashboard\?keep=1#example$/);

  const signal = await page.evaluate(() => localStorage.getItem('portal.account.preferences.changed'));
  expect(signal).toMatch(/^\d+(\.\d+){3}$/);

  await sibling.route('**/api/v1/account/preferences', (route) => route.fulfill({ status: 409 }));
  const mismatch = sibling.waitForResponse((response) => isPreferences(response.url()) && response.status() === 409);
  await expect(appearance).toBeEnabled();
  await appearance.click();
  await mismatch;
  await expect(siblingTheme).toHaveAttribute('data-app-theme', expectedTheme);
});

test('simultaneous account tabs preserve independent preference fields and revalidate once', async ({ page, context }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('second-browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/dashboard/, { timeout: 15000 });
  await page.goto('/account#account-appearance');
  const sibling = await context.newPage();
  await sibling.goto('/dashboard');
  const toggle = sibling.getByRole('button', { name: /Switch appearance|Ganti tampilan/ });
  await expect(toggle).toBeEnabled();
  const before = await sibling.locator('html').getAttribute('data-app-theme');
  const desiredLocale = await sibling.locator('html').getAttribute('lang') === 'id' ? 'en' : 'id';
  const next = before === 'dark' ? 'light' : 'dark';
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  let reads = 0;
  let writing = false;
  await sibling.route('**/api/v1/account/preferences', async (route) => {
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON()).toEqual({ theme: next });
      writing = true;
      await hold;
    } else reads++;
    await route.continue();
  });

  try {
    await toggle.click();
    await expect.poll(() => writing).toBe(true);
    await page.getByRole('combobox', { name: /^(Language|Bahasa)$/ }).click();
    await page.getByRole('option', { name: desiredLocale === 'id' ? 'Bahasa Indonesia' : 'English', exact: true }).click();
    const languageWrite = page.waitForResponse((response) => response.request().method() === 'PUT'
      && response.url().endsWith('/api/v1/account/preferences'));
    await page.getByRole('button', { name: /Save preferences|Simpan preferensi/ }).click();
    expect((await languageWrite).request().postDataJSON()).toEqual({ locale: desiredLocale });
    await expect(page.locator('html')).toHaveAttribute('lang', desiredLocale);
    expect(reads).toBe(0);
    await expect(sibling.locator('html')).toHaveAttribute('data-app-theme', before!);
  } finally {
    release();
  }

  await expect(sibling.locator('html')).toHaveAttribute('lang', desiredLocale);
  await expect(sibling.locator('html')).toHaveAttribute('data-app-theme', next);
  await expect(page.locator('html')).toHaveAttribute('data-app-theme', next);
  await expect.poll(() => reads).toBe(1);
});

test('a refresh uses the verified public brand before the runtime bundle arrives', async ({ page }) => {
  await page.goto('/login?lang=en');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  const brand = await page.evaluate(() => localStorage.getItem('starter:public-app-name'));
  expect(brand).toBeTruthy();

  let unblock = () => {};
  const held = new Promise<void>((resolve) => { unblock = resolve; });
  await page.route('**/assets/index-*.js', async (route) => { await held; await route.continue(); });
  try {
    await page.reload({ waitUntil: 'commit' });
    await expect(page).toHaveTitle(brand!);
  } finally {
    unblock();
  }
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Sign in - ' + brand);
});
