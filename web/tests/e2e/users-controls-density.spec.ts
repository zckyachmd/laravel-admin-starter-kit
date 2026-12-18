import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('compact directory controls preserve targets and keyboard focus at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    let canExport = true;
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
        teams: [{ id: fixtureId(3), name: 'Operations' }] }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_export: canExport, stats: { total: 1, active: 1, disabled: 0 },
        teams: [{ id: fixtureId(3), name: 'Operations' }, { id: fixtureId(4), name: 'Editorial' }] },
    } }));
    await page.goto('/users?lang=en');
    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    const filters = page.getByRole('region', { name: 'Directory filters' });
    const team = filters.getByRole('button', { name: 'Teams', exact: true });
    const mobile = width < 720;
    expect((await team.boundingBox())!.height).toBeGreaterThanOrEqual(mobile ? 44 : 36);
    if (!mobile) expect((await team.boundingBox())!.height).toBeLessThan(42);
    await team.press('Enter');
    const search = page.getByRole('dialog', { name: 'Search teams' });
    const input = search.getByRole('combobox');
    await expect(input).toBeFocused();
    await input.fill('Oper');
    const option = search.getByRole('option', { name: 'Operations' });
    await option.hover();
    expect((await option.boundingBox())!.height).toBe(mobile ? 44 : 32);
    expect(Math.abs((await search.boundingBox())!.width - (await team.boundingBox())!.width)).toBeLessThanOrEqual(1);
    expect(await option.evaluate((element) => getComputedStyle(element).borderRadius)).toBe('8px');
    await page.screenshot({ path: info.outputPath('search-select.png'), animations: 'disabled' });
    await input.press('Enter');
    await expect(page).toHaveURL(new RegExp(`team_id=${fixtureId(3)}`));
    await expect(team).toBeFocused();
    const exportButton = page.getByRole('button', { name: 'Export', exact: true });
    await exportButton.press('Enter');
    const menu = page.getByRole('menu', { name: 'Export' });
    const csv = menu.getByRole('menuitem', { name: 'Export CSV' });
    const xlsx = menu.getByRole('menuitem', { name: 'Export XLSX' });
    await expect(csv).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(xlsx).toBeFocused();
    expect((await xlsx.boundingBox())!.height).toBe(mobile ? 44 : 32);
    const summary = menu.getByText('1 matching account');
    await expect(summary).toBeVisible();
    await expect(summary).toHaveCSS('text-align', 'center');
    await expect(menu.locator('[role=menuitem] svg')).toHaveCount(0);
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(8);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 8);
    await xlsx.hover();
    await page.screenshot({ path: info.outputPath('export-hover-focus.png'), animations: 'disabled' });
    await page.mouse.down();
    expect(await xlsx.evaluate((element) => element.matches(':active'))).toBe(true);
    await page.screenshot({ path: info.outputPath('export-pressed.png'), animations: 'disabled' });
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await expect(exportButton).toBeFocused();
    await exportButton.press('ArrowDown');
    await expect(csv).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu).toBeHidden();
    await expect(exportButton).toBeFocused();
    const rowAction = page.getByRole('button', { name: /actions.*Nara Lestari/i });
    await rowAction.hover();
    if (mobile) expect((await rowAction.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await rowAction.press('Enter');
    await expect(page.getByRole('menu', { name: /Nara Lestari/ })).toBeVisible();
    await page.screenshot({ path: info.outputPath('table-control-open.png'), animations: 'disabled' });

    canExport = false;
    await page.reload();
    const filter = page.getByRole('button', { name: /^Filter/ });
    const query = page.locator('.users-search input');
    await expect(page.getByText('Nara Lestari')).toBeVisible();
    await expect(exportButton).toHaveCount(0);
    expect((await filter.boundingBox())!.y).toBe((await query.boundingBox())!.y);
    await page.screenshot({ path: info.outputPath('toolbar-without-export.png'), animations: 'disabled' });
  });
}
