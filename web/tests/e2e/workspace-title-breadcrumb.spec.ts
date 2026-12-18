import { expect, test } from '../cross-app-test';

for (const [width, locale] of [[320, 'en'], [390, 'id'], [768, 'en'], [1440, 'id']] as const) {
  test.describe(`${width}px (${locale})`, () => {
    test.use({ viewport: { width, height: 880 }, hasTouch: width <= 768 });

    test('workspace heading and current breadcrumb fit with keyboard access to Dashboard', async ({ page }, info) => {
      const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
      if (!password) throw new Error('Start with npm --prefix web run test:e2e.');
      await page.goto('/login?lang=en');
      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 12_000 });
      await page.goto(`/users?lang=${locale}`);
      const title = page.getByRole('heading', { level: 1, name: locale === 'en' ? 'User Directory' : 'Pengguna', exact: true });
      const breadcrumb = page.locator('.portal-breadcrumb');
      const current = breadcrumb.locator('[aria-current=page]');
      await expect(title).toBeVisible();
      await expect(current).toHaveText(locale === 'en' ? 'Users' : 'Pengguna');
      await page.screenshot({ path: info.outputPath('users.png'), animations: 'disabled' });

      await expect(title).toHaveCSS('font-size', width >= 1024 ? '30px' : '24px');
      await expect(title).toHaveCSS('line-height', width >= 1024 ? '36px' : '30px');
      await expect(title).toHaveCSS('font-weight', '700');

      const home = breadcrumb.getByRole('link', { name: locale === 'en' ? 'Dashboard' : 'Dasbor', exact: true });
      await home.focus();
      await expect(home).toBeFocused();
      expect(await current.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      await current.evaluate(node => { node.textContent = 'A deliberately long translated page name without enough room'; });
      const geometry = await current.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        const actions = document.querySelector('.portal-shell-actions')!.getBoundingClientRect();
        return { width: bounds.width, endsBeforeActions: bounds.right < actions.left, scroll: document.documentElement.scrollWidth };
      });
      expect(geometry.width).toBeGreaterThan(32);
      expect(geometry.endsBeforeActions).toBe(true);
      expect(geometry.scroll).toBe(width);
      await home.press('Enter');
      await expect(page).toHaveURL(/\/dashboard/);
    });
  });
}
