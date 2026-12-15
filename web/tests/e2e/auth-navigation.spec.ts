import { expect, test } from '@playwright/test';

test('auth links stay in one document and localize the page title', async ({ page }) => {
  const documents: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(new URL(request.url()).pathname);
    }
  });
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: '', password_recovery: 'preview', passkey_sign_in: false, member_invitation: false } },
  }));
  await page.goto('/login?lang=id');
  await expect(page).toHaveTitle('Masuk - Laravel Portal Starter Kit');
  const bar = page.locator('.portal-route-progress');
  await expect(bar).toHaveCSS('height', '2px');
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
