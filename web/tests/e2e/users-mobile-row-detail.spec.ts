import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('Users compact row details fill the full row and preserve touch targets at ' + width, async ({ browser, baseURL }, info) => {
    const mobile = width < 620;
    const context = await browser.newContext({ baseURL, viewport: { width, height: 840 },
      hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
        meta: { account_preferences: { locale: 'en', theme: 'light' } },
      } }));
      const email = 'a.very.long.unbroken.fixture.email.address@example.test';
      const teamName = 'OperationsAndEditorialForTheInternationalDistrictWithLongName';
      const member = {
        id: fixtureId(42), name: 'Nara Lestari', email, is_disabled: false, is_admin: false,
        teams: [{ id: fixtureId(3), name: teamName }, { id: fixtureId(4), name: 'Editorial' }],
        security: { email_verified: true, passkey_configured: false, totp_configured: true },
      };
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: [member, { ...member, id: fixtureId(43), name: 'Rafi Putra' }],
        meta: { current_page: 1, last_page: 1, per_page: 25, total: 2 },
      } }));
      await page.goto('/users?lang=en');
      const row = page.getByRole('row').filter({ hasText: 'Nara Lestari' });
      await expect(row).toBeVisible();
      const expand = row.locator('.users-row-expand');
      const details = page.locator('.data-table-expanded');
      if (!mobile) {
        await expect(expand).toBeHidden();
        await expect(page.getByRole('columnheader', { name: 'Teams' })).toBeVisible();
        await expect(details).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('desktop-unchanged.png'), animations: 'disabled' });
        return;
      }
      const before = (await row.boundingBox())!;
      const target = (await expand.boundingBox())!;
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
      expect((await expand.locator('svg').boundingBox())!.width).toBe(13);
      await expand.tap({ position: { x: 2, y: target.height / 2 } });
      await expect(expand).toHaveAttribute('aria-expanded', 'true');
      await expect(details).toBeVisible();
      await expect(details).toHaveAttribute('id', (await expand.getAttribute('aria-controls'))!);
      await expect(details.getByText(email, { exact: true })).toBeVisible();
      await expect(details.getByText(teamName + ', Editorial', { exact: true })).toBeVisible();
      await expect(details.getByText('Email verified', { exact: true })).toBeVisible();
      const cell = (await details.getByRole('cell').boundingBox())!;
      expect(cell.x).toBe(before.x);
      expect(cell.width).toBe(before.width);
      const values = await details.locator('dd').evaluateAll((entries) => entries.map((entry) => ({
        x: entry.getBoundingClientRect().x, width: entry.clientWidth, scrollWidth: entry.scrollWidth,
      })));
      expect(new Set(values.map(({ x }) => x)).size).toBe(1);
      expect(values.every(({ width, scrollWidth }) => scrollWidth <= width + 1)).toBeTruthy();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: info.outputPath('mobile-detail-full-width.png'), animations: 'disabled' });
      const other = page.getByRole('row').filter({ hasText: 'Rafi Putra' }).locator('.users-row-expand');
      await other.tap();
      await expect(expand).toHaveAttribute('aria-expanded', 'false');
      await expect(other).toHaveAttribute('aria-expanded', 'true');
      await expect(details).toHaveCount(1);
      await other.tap();
      await expect(details).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
}
