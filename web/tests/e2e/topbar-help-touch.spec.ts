import { expect, test } from '../cross-app-test';

for (const [width, touch] of [[320, true], [390, true], [768, true], [1440, false]] as const) {
  test.describe(`${width}px ${touch ? 'touch' : 'mouse'}`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: touch });

    test('topbar and Help use the appropriate hit targets', async ({ page }) => {
      const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
      if (!password) throw new Error('Start with npm --prefix web run test:e2e.');
      await page.goto('/login?lang=en');
      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard/);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(touch);

      const topbar = page.locator('.portal-topbar');
      const icons = topbar.locator('.portal-shell-icon:visible');
      await expect(icons).toHaveCount(4);
      for (const icon of await icons.all()) {
        const box = (await icon.boundingBox())!;
        expect(box.width).toBe(touch ? 44 : 36);
        expect(box.height).toBe(touch ? 44 : 36);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      const command = topbar.getByRole('button', { name: 'Search commands' });
      if (width >= 768) await expect(command).toHaveCSS('height', touch ? '44px' : '36px');
      const account = topbar.getByRole('button', { name: 'Account menu' });
      if (touch) await account.tap();
      else await account.click();
      await page.getByRole('link', { name: 'Help', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeVisible();
      const search = page.getByRole('searchbox', { name: 'User guides' });
      await expect(search).toHaveCSS('height', touch ? '44px' : '42px');
      await search.fill('get started');
      const topic = page.locator('.portal-help-topics article');
      await expect(topic).toHaveCount(1);
      if (touch) {
        const body = (await topic.locator('p').boundingBox())!;
        await page.touchscreen.tap(body.x + 10, body.y + body.height / 2);
      } else await topic.getByRole('link', { name: 'Get started with the Portal' }).click();
      await expect(page).toHaveURL(/\/dashboard/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  });
}
