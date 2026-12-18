import { expect, test, type Locator } from '../cross-app-test';

for (const width of [1440, 768, 390, 320]) {
  test('Directory v4 toolbar respects keyboard, popup geometry and permissions at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: 200, name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    const member = { id: 42, name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
      teams: [{ id: 3, name: 'Operations' }] };
    let canExport = true;
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_export: canExport,
        stats: { total: 1, active: 1, disabled: 0 }, teams: member.teams },
    } }));
    await page.goto('/users?lang=en&team_id=3');
    const filter = page.getByRole('button', { name: /^Filter/ });
    const exportButton = page.getByRole('button', { name: 'Export', exact: true });
    const columnButton = page.getByRole('button', { name: 'Table columns', exact: true });
    const searchSurface = page.locator('.users-search.ui-input-group');
    const search = searchSurface.locator('input');
    const menu = page.getByRole('menu', { name: 'Export' });
    const capture = (state: string) => page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' });
    const surface = (button: Locator) => button.evaluate((node) => {
      const css = getComputedStyle(node);
      return { height: node.getBoundingClientRect().height, radius: css.borderRadius, background: css.backgroundColor,
        outline: css.outlineStyle, outlineOffset: css.outlineOffset };
    });
    const cornerParity = (popup: Locator, selector: string) => popup.evaluate((node, row) => {
      const css = getComputedStyle(node);
      return [parseFloat(css.borderRadius), parseFloat(css.paddingInlineStart) + parseFloat(css.borderInlineStartWidth),
        parseFloat(getComputedStyle(node.querySelector(row)!).borderRadius)] as const;
    }, selector);
    const aligned = async (trigger: Locator, popup: Locator) => {
      const field = (await trigger.boundingBox())!;
      const overlay = (await popup.boundingBox())!;
      expect(Math.abs(overlay.x - field.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(overlay.x + overlay.width - field.x - field.width)).toBeLessThanOrEqual(1);
      expect(overlay.x).toBeGreaterThanOrEqual(0);
      expect(overlay.x + overlay.width).toBeLessThanOrEqual(width);
    };
    const filterRegion = page.getByRole('region', { name: 'Directory filters' });
    const status = filterRegion.getByRole('button', { name: 'Status', exact: true });
    const teams = filterRegion.getByRole('button', { name: 'Teams', exact: true });
    await expect(exportButton).toBeVisible();
    const compact = await filter.isVisible();
    if (width === 1440) expect(compact).toBe(false);
    if (width <= 390) expect(compact).toBe(true);
    const idle = await surface(exportButton);
    expect(idle.height).toBeGreaterThanOrEqual(44);
    expect(idle.radius).toBe('14px');
    expect((await surface(columnButton)).radius).toBe(idle.radius);
    expect(await searchSurface.evaluate((node) => getComputedStyle(node).borderRadius)).toBe(idle.radius);
    await capture('idle');

    if (compact) {
      await filter.hover();
      expect((await surface(filter)).background).not.toBe(idle.background);
      await filter.click();
      await expect(filter).toHaveAttribute('aria-expanded', 'true');
    }
    await expect(filterRegion).toBeVisible();
    await expect(status).toBeVisible();
    await expect(teams).toBeVisible();
    expect((await surface(status)).radius).toBe((await surface(teams)).radius);
    expect((await surface(status)).height).toBe((await surface(teams)).height);
    await capture('filters');
    if (compact) await filter.click();

    await exportButton.click();
    await expect(menu).toBeVisible();
    const [radius, inset, itemRadius] = await cornerParity(menu, '[role=menuitem]');
    expect(radius).toBe(12);
    expect(itemRadius).toBe(Math.max(0, radius - inset));
    expect((await surface(exportButton)).background).not.toBe(idle.background);
    await capture('export-open');
    await page.keyboard.press('Escape');

    await page.mouse.move(0, 0);
    await search.focus();
    await page.keyboard.press('Tab');
    await expect(searchSurface.getByRole('button', { name: 'Search', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    if (compact) {
      await expect(filter).toBeFocused();
      await page.keyboard.press('Tab');
    } else {
      await expect(teams).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(status).toBeFocused();
      await page.keyboard.press('Tab');
    }
    await expect(exportButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(columnButton).toBeFocused();
    if (compact) await filter.press('Enter');

    await status.press('Enter');
    const statusList = page.getByRole('menu');
    await expect(statusList).toBeVisible();
    const statusItem = statusList.getByRole('menuitemradio', { name: 'All statuses' });
    expect((await statusItem.boundingBox())!.height).toBe(width < 720 ? 44 : 32);
    await expect(statusItem).toHaveCSS('border-radius', '8px');
    await aligned(status, statusList);
    await capture('status-select');
    await page.keyboard.press('Escape');
    await expect(statusList).toBeHidden();
    await expect(status).toBeFocused();

    await teams.press('Enter');
    const teamSelect = page.getByRole('dialog', { name: 'Search teams' });
    await expect(teamSelect.getByRole('combobox')).toBeFocused();
    await aligned(teams, teamSelect);
    const frame = (await teamSelect.boundingBox())!;
    const searchField = (await teamSelect.locator('.ui-select-search-input').boundingBox())!;
    expect(searchField.x - frame.x).toBeCloseTo(4, 0);
    expect(frame.x + frame.width - searchField.x - searchField.width).toBeCloseTo(4, 0);
    await expect(teamSelect.getByRole('option', { name: 'All teams' })).toHaveCSS('border-radius', '8px');
    await capture('teams-select');
    await page.keyboard.press('Escape');

    canExport = false;
    await page.reload();
    await expect(page.getByText(member.name)).toBeVisible();
    await expect(exportButton).toHaveCount(0);
    await expect(columnButton).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await capture('without-export');
  });
}
