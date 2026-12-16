import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, password: string) {
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`ending another real session shows a single Sonner notice at ${viewport.width}px`, async ({ browser, page, baseURL }) => {
    const mobile = viewport.width < 500;
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: mobile ? 'dark' : 'light', reducedMotion: 'reduce' });
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    const other = await browser.newContext({ baseURL,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1',
    });
    try {
      const otherPage = await other.newPage();
      await signIn(otherPage, password);
      await signIn(page, password);
      await page.goto('/account?lang=en#account-sessions');
      const region = page.getByRole('region', { name: 'Devices and sessions' });
      const end = region.getByRole('button', { name: /End session · .*iOS/ });
      await end.click();
      const confirm = page.getByRole('alertdialog');
      await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await confirm.getByRole('button', { name: 'Confirm end session' }).click();
      await expect(confirm).toHaveCount(0);
      const toast = page.locator('[data-sonner-toast][data-type="success"]');
      await expect(toast).toContainText('Session ended.');
      await expect(toast).not.toHaveAttribute('data-rich-colors', 'true');
      expect((await toast.boundingBox())?.width).toBeLessThanOrEqual(320);
      const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
      if (capture) await page.screenshot({
        path: `${capture}/session-toast-${mobile ? 'dark-mobile' : 'light'}.png`,
        animations: 'disabled',
      });
      await expect(region.getByText('Session ended.')).toHaveCount(0);
      await expect(end).toHaveCount(0);
      await otherPage.reload();
      await expect(otherPage.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
    } finally {
      await other.close();
    }
  });
}
