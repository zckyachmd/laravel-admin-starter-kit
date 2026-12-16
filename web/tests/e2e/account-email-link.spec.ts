import { expect, test } from '@playwright/test';

test('a signed-out mailbox proof is scrubbed before navigation and cannot auto-confirm', async ({ page }) => {
  const token = 'e'.repeat(64);
  let requests = 0;
  await page.route('**/api/v1/account/email/**', async (route) => {
    requests++;
    await route.fulfill({ status: 500 });
  });
  await page.goto(`/account?section=profile&lang=en#verify-email=${token}`);
  await expect(page).toHaveURL(/\/account\?section=profile&lang=en$/);
  await expect(page.getByRole('heading', { name: 'Confirm email address' })).toBeVisible();
  await expect(page.getByText('Sign in with the original account', { exact: false })).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?lang=en$/);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain(token);
  expect(requests).toBe(0);
});
