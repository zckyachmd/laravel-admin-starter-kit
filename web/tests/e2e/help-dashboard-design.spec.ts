import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const [width, locale, theme] of [[320, 'en', 'light'], [390, 'id', 'dark'], [768, 'en', 'dark'], [1440, 'id', 'light']] as const) {
  test.describe(`${width}px ${locale} ${theme}`, () => {
    const touch = width <= 768;
    test.use({ viewport: { width, height: 900 }, hasTouch: touch, colorScheme: theme, reducedMotion: 'reduce' });

    test('Dashboard and Help card hierarchy, focus, and navigation', async ({ page }, info) => {
      await page.clock.setFixedTime(new Date('2026-12-18T02:00:00Z'));
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(7), name: 'Demo Operator', email: 'operator@example.test', navigation: { users: true } },
        meta: { account_preferences: { locale, theme } },
      } }));
      await page.goto('/dashboard?lang=' + locale);
      const hero = page.locator('.dashboard-hero');
      await expect(hero.locator('.dashboard-clock-reading time')).toBeVisible();
      await expect(hero).toHaveCSS('border-radius', '20px');
      await expect(hero.getByRole('link')).toHaveCount(0);
      await expect(hero.getByRole('button')).toHaveCount(0);
      const cards = page.locator('.dashboard-overview-card');
      await expect(cards).toHaveCount(2);
      const shortcut = cards.first().getByRole('link').first();
      await expect(shortcut).toHaveAttribute('href', '/users?lang=' + locale);
      await page.keyboard.press('Tab');
      await shortcut.focus();
      expect(await shortcut.evaluate(node => node.matches(':focus-visible'))).toBe(true);
      await expect(cards.first()).toHaveCSS('border-radius', '16px');
      await expect(cards.first().getByRole('heading')).toHaveCSS('font-size', '16px');
      await expect(cards.first().getByRole('heading')).toHaveCSS('line-height', '22px');
      await expect(shortcut.locator('strong')).toHaveCSS('font-size', '14px');
      await expect(shortcut).toHaveCSS('outline-color', 'rgb(101, 137, 215)');
      await expect(shortcut).toHaveCSS('outline-offset', '-2px');
      const box = (await shortcut.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: info.outputPath('dashboard.png') });

      await page.goto('/help?lang=' + locale);
      const help = page.locator('.portal-help');
      const search = help.getByRole('searchbox');
      const topics = help.locator('.portal-help-topics > article');
      const title = locale === 'en' ? 'Get started with the Portal' : 'Mulai menggunakan Portal';
      const topic = help.getByRole('link', { name: title, exact: true });
      await search.focus();
      await page.keyboard.press('Tab');
      await expect(topic).toBeFocused();
      expect(await topic.evaluate(node => node.matches(':focus-visible'))).toBe(true);
      const heading = topics.first().getByRole('heading');
      await expect(topics.first()).toHaveCSS('border-radius', '16px');
      await expect(heading).toHaveCSS('font-size', '16px');
      await expect(heading).toHaveCSS('line-height', '22px');
      await expect(heading).toHaveCSS('font-weight', '700');
      const ring = await topic.evaluate((node, coarse) => {
        const style = getComputedStyle(node, coarse ? '::after' : null);
        return [style.outlineColor, style.outlineWidth, style.outlineOffset];
      }, touch);
      expect(ring).toEqual(['rgb(101, 137, 215)', '2px', '-2px']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: info.outputPath('help.png') });

      await search.fill(title);
      await expect(topics).toHaveCount(1);
      await page.keyboard.press('Tab');
      await expect(topic).toBeFocused();
      await topic.press('Enter');
      await expect(page).toHaveURL(/\/dashboard/);
      if (touch) {
        await page.goto('/help?lang=' + locale);
        const body = (await topics.first().locator('p').boundingBox())!;
        await page.touchscreen.tap(body.x + 5, body.y + body.height / 2);
        await expect(page).toHaveURL(/\/dashboard/);
      }
    });
  });
}
