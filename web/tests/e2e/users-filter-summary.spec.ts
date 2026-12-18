import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [320, 390, 768, 1440]) {
  test('active filter summary keeps labels and focus usable at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    const team = { id: fixtureId(3), name: 'Operations and Editorial for the International Support District' };
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false, teams: [team] }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_export: true,
        stats: { total: 1, active: 1, disabled: 0 }, teams: [team] },
    } }));
    await page.goto(`/users?lang=en&team_id=${fixtureId(3)}&status=active`);
    const summary = page.locator('.users-toolbar-summary');
    const result = summary.locator('[data-slot=directory-result-count]');
    const clear = page.getByRole('button', { name: 'Clear filters', exact: true });
    const teamChip = page.getByRole('button', { name: 'Remove filter: ' + team.name });
    const statusChip = page.getByRole('button', { name: 'Remove filter: Active' });
    await expect(result).toHaveText('1 result');
    await expect(clear).toHaveCount(1);
    await expect(teamChip).toBeVisible();
    await expect(statusChip).toBeVisible();
    const viewport = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(viewport).toBe(width);
    if (width <= 390) {
      const resultBox = (await result.boundingBox())!;
      const clearBox = (await clear.boundingBox())!;
      const teamBox = (await teamChip.boundingBox())!;
      const clearTextOffset = await clear.evaluate((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const text = range.getBoundingClientRect();
        const bounds = button.getBoundingClientRect();
        return Math.abs(text.top + text.height / 2 - (bounds.top + bounds.height / 2));
      });
      expect(clearTextOffset).toBeLessThanOrEqual(2);
      expect(clearBox.height).toBeGreaterThanOrEqual(44);
      expect(resultBox.y + resultBox.height / 2).toBeCloseTo(clearBox.y + clearBox.height / 2, 0);
      expect(teamBox.y).toBeGreaterThan(clearBox.y + clearBox.height);
      expect(teamBox.x + teamBox.width).toBeLessThanOrEqual(width);
      await clear.focus();
      await page.keyboard.press('Tab');
      await expect(statusChip).toBeFocused();
    } else {
      await teamChip.focus();
      await page.keyboard.press('Tab');
      await expect(clear).toBeFocused();
    }
    await summary.screenshot({ path: info.outputPath('active-filter-summary.png'), animations: 'disabled' });
    await clear.click();
    await expect(page).not.toHaveURL(/(?:team_id|status)=/);
    await expect(clear).toHaveCount(0);
    if (width <= 390) await expect(page.getByRole('button', { name: /^Filter/ })).toBeFocused();
  });
}
