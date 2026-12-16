import { expect, test } from '@playwright/test';

test('auth links stay in one document and localize the page title', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const documents: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(new URL(request.url()).pathname);
    }
  });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { app_name: 'Laravel Portal Starter Kit', portal_prefix: '', password_recovery: 'preview', passkey_sign_in: false } },
  }));
  await page.goto('/login?lang=id');
  await expect(page).toHaveTitle('Masuk - Laravel Portal Starter Kit');
  const bar = page.locator('.portal-route-progress');
  await expect(bar).toHaveCSS('height', '2px');
  await expect(bar).toHaveCSS('background-color', 'rgb(23, 79, 199)');
  await bar.evaluate((el) => { (el as HTMLElement).dataset.testOld = '1'; });
  await page.getByRole('link', { name: 'Lupa kata sandi?' }).click();
  await expect(page).toHaveURL(/\/forgot-password\?lang=id$/);
  await expect(page).toHaveTitle('Lupa Kata Sandi - Laravel Portal Starter Kit');
  await expect(bar).not.toHaveAttribute('data-test-old');
  await page.getByRole('button', { name: 'Bahasa: Bahasa Indonesia' }).click();
  await bar.evaluate((el) => { (el as HTMLElement).dataset.testOld = '1'; });
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page).toHaveTitle('Forgot Password - Laravel Portal Starter Kit');
  await expect(bar).toHaveAttribute('data-test-old', '1');
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  await expect(page).toHaveTitle('Sign in - Laravel Portal Starter Kit');
  expect(documents).toEqual(['/login']);
});

test('recovery Back restores the guest frame before the server finishes rechecking session', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let resolveCheck: (() => void) | undefined;
  const pauseCheck = new Promise<void>((resolve) => { resolveCheck = resolve; });
  let hold = false;
  let held = 0;
  const documents: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(new URL(request.url()).pathname);
    }
  });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { app_name: 'Laravel Portal Starter Kit', portal_prefix: '', password_recovery: 'preview', passkey_sign_in: true, remember_session: true } },
  }));
  await page.route('**/api/v1/auth/session', async (route) => {
    if (hold && new URL(page.url()).pathname === '/login') {
      held++;
      await pauseCheck;
    }
    await route.fulfill({ status: 401, json: {} });
  });
  try {
    await page.goto('/login?lang=en');
    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
    const card = page.locator('.auth-body');
    const login = await card.boundingBox();
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await page.getByRole('heading', { name: 'Forgot your password?' }).waitFor();
    const forgot = await card.boundingBox();
    expect(forgot).toMatchObject({ x: login?.x, width: login?.width });
    expect(forgot!.height).toBeLessThan(login!.height);
    hold = true;
    await page.getByRole('button', { name: 'Back to sign in' }).click();
    await expect.poll(() => held).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
    expect(await card.boundingBox()).toEqual(login);
    await expect(page.locator('.auth--gate')).toHaveCount(0);
    expect(documents).toEqual(['/login']);
  } finally {
    resolveCheck?.();
  }
});

test('mobile recovery uses the login card width and top edge without forcing its height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { app_name: 'Laravel Portal Starter Kit', portal_prefix: '', password_recovery: 'preview', passkey_sign_in: false } },
  }));
  await page.goto('/login?lang=id');
  await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
  const card = page.locator('.auth-body');
  const login = await card.boundingBox();
  await page.getByRole('link', { name: 'Lupa kata sandi?' }).click();
  await page.getByRole('heading', { name: 'Lupa kata sandi?' }).waitFor();
  const forgot = await card.boundingBox();
  expect(forgot).toMatchObject({ x: login?.x, y: login?.y, width: login?.width });
  expect(forgot!.height).toBeLessThan(login!.height);
});
