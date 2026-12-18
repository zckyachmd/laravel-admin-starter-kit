import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('Users row feedback is rounded without moving cells at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: ['Nara Lestari', 'Rafi Putra'].map((name, index) => ({
        id: fixtureId(index + 41), name, email: 'fixture' + index + '@example.test',
        is_disabled: false, is_admin: false, teams: [{ id: fixtureId(3), name: 'Operations' }],
      })),
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 2, stats: { total: 2, active: 2, disabled: 0 } },
    } }));
    await page.goto('/users?lang=en');
    const row = page.getByRole('row').filter({ hasText: 'Nara Lestari' });
    const last = page.getByRole('row').filter({ hasText: 'Rafi Putra' });
    const identity = row.getByRole('rowheader');
    const action = row.getByRole('button', { name: 'Actions for Nara Lestari' });
    const paint = () => row.evaluate((element) => {
      const layer = getComputedStyle(element.firstElementChild!, '::before');
      return { radius: layer.borderRadius, position: layer.position, inset: layer.inset, hitTest: layer.pointerEvents,
        color: layer.backgroundColor, outline: layer.boxShadow, base: getComputedStyle(element).backgroundColor };
    });
    await expect(row).toBeVisible();
    await expect(last).toHaveCSS('border-bottom-width', '0px');
    expect(await identity.count()).toBe(1);
    const heading = page.getByRole('columnheader', { name: 'Name' });
    expect((await identity.boundingBox())!.x).toBe((await heading.boundingBox())!.x);
    const idle = await paint();
    expect(idle).toMatchObject({ radius: '8px', position: 'absolute', inset: '0px', hitTest: 'none', outline: 'none' });
    const original = [await row.boundingBox(), await identity.boundingBox(), await action.boundingBox(), await last.boundingBox()];
    await identity.hover();
    const hover = await paint();
    expect(hover.color).not.toBe(idle.color);
    expect(hover.base).toBe(idle.base);
    await page.screenshot({ path: info.outputPath('row-hover.png'), animations: 'disabled' });
    await row.screenshot({ path: info.outputPath('row-hover-edge-proof.png'), animations: 'disabled' });
    await page.mouse.down();
    expect((await paint()).color).not.toBe(hover.color);
    await page.screenshot({ path: info.outputPath('row-pressed.png'), animations: 'disabled' });
    await page.mouse.up();
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await action.focus();
    await expect(action).toBeFocused();
    expect((await paint()).outline).not.toBe('none');
    expect([await row.boundingBox(), await identity.boundingBox(), await action.boundingBox(), await last.boundingBox()]).toEqual(original);
    await page.screenshot({ path: info.outputPath('row-focus.png'), animations: 'disabled' });

    if (width < 620) {
      await row.getByRole('button', { name: /show.*Nara Lestari/i }).click();
      await expect(row).toHaveAttribute('data-expanded', 'true');
      const expansion = page.locator('.data-table-expanded');
      await expect(expansion.getByText('Operations')).toBeVisible();
      expect((await paint()).base).not.toBe(idle.base);
      await page.screenshot({ path: info.outputPath('row-expanded.png'), animations: 'disabled' });
    }
  });
}
