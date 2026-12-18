import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [390, 1440]) {
  test(`Activate reason selector stays above its confirmation at ${width}px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL, viewport: { width, height: 840 }, hasTouch: width === 390,
    });
    try {
      const page = await context.newPage();
      const actor = { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } };
      const member = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test',
        is_admin: false, is_disabled: true, requires_setup: false, status_revision: 2 };
      await page.route('**/api/v1/auth/session*', (route) => route.fulfill({
        json: { data: actor, meta: { account_preferences: { locale: 'en', theme: 'light' } } },
      }));
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_change_status: true },
      } }));
      await page.route(`**/api/v1/users/${member.id}`, (route) => route.fulfill({ json: { data: member } }));
      await page.goto(`/users/${member.id}?lang=en`);
      const drawer = page.getByRole('dialog', { name: 'User details' });
      const activate = drawer.getByRole('button', { name: 'Activate', exact: true });
      await activate.click();
      const modal = page.getByRole('dialog', { name: 'Activate?' });
      const reason = modal.getByRole('combobox', { name: 'Reason category' });
      const listbox = page.getByRole('listbox');
      const select = () => width === 390 ? reason.tap() : reason.click();
      await select();
      await expect(listbox).toBeVisible();
      const option = listbox.getByRole('option', { name: 'Account security' });
      await expect.poll(() => option.evaluate((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }), { timeout: 1200 }).toBe(true);
      await page.keyboard.press('Escape');
      await expect(listbox).toHaveCount(0);
      await expect(modal).toBeVisible();
      await expect(reason).toBeFocused();
      await select();
      if (width === 390) await option.tap(); else await option.click();
      await expect(reason).toContainText('Account security');
      await modal.getByRole('button', { name: 'Cancel' }).click();
      await expect(modal).toHaveCount(0);
      await expect(drawer).toBeVisible();
      await expect(activate).toBeFocused();
    } finally {
      await context.close();
    }
  });
}
