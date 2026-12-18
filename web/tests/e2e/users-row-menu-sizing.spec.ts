import { fixtureId } from '../support/fixture-id';
import { expect, test, type Locator } from '../cross-app-test';

for (const [width, touch] of [[320, true], [390, true], [768, true], [768, false], [1440, false]] as const) {
  test.describe(`row menus at ${width}px (${touch ? 'touch' : 'mouse'})`, () => {
    test.use({ hasTouch: touch, isMobile: touch, viewport: { width, height: 620 } });

    test('ellipsis and row context follow the action menu dimensions', async ({ page }, info) => {
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
        meta: { account_preferences: { locale: 'en', theme: 'light' } },
      } }));
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: [{ id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false, teams: [] }],
        meta: { current_page: 1, last_page: 1, total: 1, per_page: 25, can_change_status: true },
      } }));
      await page.goto('/users?lang=en');
      const button = page.getByRole('button', { name: 'Actions for Nara Lestari' });
      const menu = page.getByRole('menu', { name: 'Actions for Nara Lestari' });
      const first = menu.getByRole('menuitem', { name: 'View details' });
      await expect(button).toBeVisible();
      const itemHeight = touch ? 44 : 36;

      async function verifyMenu(popup: Locator, label: string) {
        await expect(popup).toBeVisible();
        await expect(popup).toHaveCSS('border-radius', '12px');
        for (const item of await popup.getByRole('menuitem').all()) {
          await expect(item).toHaveCSS('min-block-size', itemHeight + 'px');
          await expect(item).toHaveCSS('font-size', '14px');
          await expect(item).toHaveCSS('line-height', '20px');
          await expect(item).toHaveCSS('border-radius', '8px');
          const box = (await item.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(itemHeight);
        }
        const bounds = (await popup.boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(7);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 7);
        expect(bounds.y).toBeGreaterThanOrEqual(0);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(620);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        await page.screenshot({ path: info.outputPath(label + '.png'), animations: 'disabled' });
      }

      if (touch) await button.tap();
      else await button.click();
      await expect(first).toBeFocused();
      await verifyMenu(menu, 'ellipsis');
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(button).toBeFocused();

      if (!touch) {
        const row = page.getByRole('rowheader', { name: /Nara Lestari/ });
        const name = row.getByText('Nara Lestari', { exact: true });
        // The compact row's left edge belongs to its interactive expand target.
        expect(await name.evaluate((label) => {
          const box = label.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return label.contains(hit) && !hit?.closest('a, button, input, textarea, select, [contenteditable], [role=button]');
        })).toBe(true);
        await name.click({ button: 'right' });
        await verifyMenu(menu, 'context');
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(button).toBeFocused();
      }

      await button.press('Shift+F10');
      await expect(first).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem', { name: 'Account history' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(button).toBeFocused();
    });
  });
}
