import { expect, test } from '@playwright/test';

test.describe('browser language preferences', () => {
  test.use({ locale: 'id-ID' });

  test('uses browser Indonesian and preserves an explicit override across auth navigation', async ({ page }) => {
    await page.goto('/?lang=en');
    await expect(page).toHaveURL(/\/portal\/login\?lang=en$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible();
    await page.goto('/portal/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Masuk ke akun' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('portal.auth.language'))).toBeNull();

    // An unsupported first preference may be followed by a language the Portal supports.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'languages', { configurable: true, value: ['fr-FR', 'en-GB'] });
      window.dispatchEvent(new Event('languagechange'));
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible();

    await page.getByRole('button', { name: 'Language: English' }).click();
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page).toHaveURL(/\/portal\/login\?lang=en$/);

    await page.goto('/portal/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible();
    // Link-local overrides do not overwrite the user’s saved choice.
    await page.goto('/portal/login?lang=id');
    await expect(page.getByRole('heading', { level: 1, name: 'Masuk ke akun' })).toBeVisible();
    await page.goto('/portal/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible();
  });
});

test('Appearance follows live system changes until explicitly toggled', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/portal/login');
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
  const currentBackground = () => page.locator('.portal-auth').evaluate((node) => getComputedStyle(node).backgroundColor);
  const darkBackground = await currentBackground();
  const login = page.getByLabel('Email address or username');
  await login.fill('fixture-user');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
  expect(await currentBackground()).not.toBe(darkBackground);
  await expect(login).toHaveValue('fixture-user');

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('data-auth-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await currentBackground()).toBe(darkBackground);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('data-auth-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Language: English' })).toHaveAttribute('aria-expanded', 'false');
});
