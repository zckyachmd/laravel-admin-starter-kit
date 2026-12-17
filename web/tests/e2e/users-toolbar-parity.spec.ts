import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('Filter and Export share visual states at ' + width, async ({ page }, info) => {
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
    const searchSurface = page.locator('.users-search.ui-input-group');
    const search = searchSurface.locator('input');
    const menu = page.getByRole('menu', { name: 'Export' });
    const capture = (state: string) => page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' });
    const surface = (button: typeof filter) => button.evaluate((element) => {
      const style = getComputedStyle(element);
      const icons = Array.from(element.querySelectorAll('svg')).map((icon) => {
        const bounds = icon.getBoundingClientRect();
        return [Math.round(bounds.width), Math.round(bounds.height)];
      });
      return { height: element.getBoundingClientRect().height, radius: style.borderRadius,
        padding: style.paddingInline, gap: style.columnGap, background: style.backgroundColor,
        outline: style.outline, outlineOffset: style.outlineOffset, icons };
    });
    await expect(exportButton).toBeVisible();
    const idle = await surface(filter);
    expect(idle.height).toBeGreaterThanOrEqual(44);
    expect(idle.radius).toBe('14px');
    expect(await searchSurface.evaluate((node) => getComputedStyle(node).borderRadius)).toBe(idle.radius);
    expect(await surface(exportButton)).toEqual(idle);
    await capture('idle');

    await filter.hover();
    const hovered = await surface(filter);
    await exportButton.hover();
    expect(hovered.background).not.toBe(idle.background);
    expect(await surface(exportButton)).toEqual(hovered);

    await filter.hover();
    await page.mouse.down();
    const pressed = await surface(filter);
    await page.mouse.up();
    const filterOpen = await surface(filter);
    await expect(filter).toHaveAttribute('aria-expanded', 'true');
    await capture('filter-open');
    await filter.click();

    await exportButton.hover();
    await page.mouse.down();
    expect(await surface(exportButton)).toEqual(pressed);
    await page.mouse.up();
    await expect(menu).toBeVisible();
    const corners = await menu.evaluate((node) => {
      const surface = getComputedStyle(node);
      return {
        radius: parseFloat(surface.borderRadius),
        inset: parseFloat(surface.paddingInlineStart) + parseFloat(surface.borderInlineStartWidth),
        inner: parseFloat(getComputedStyle(node.querySelector('[role=menuitem]')!).borderRadius),
      };
    });
    expect(corners.radius).toBe(12);
    expect(corners.inner).toBe(Math.max(0, corners.radius - corners.inset));
    expect((await surface(exportButton)).background).toBe(filterOpen.background);
    expect(filterOpen.background).not.toBe(idle.background);
    await capture('export-open');
    await page.keyboard.press('Escape');

    await page.mouse.move(0, 0);
    await search.focus();
    await page.keyboard.press('Tab');
    await expect(searchSurface.getByRole('button', { name: 'Search', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(filter).toBeFocused();
    const focused = await surface(filter);
    await page.keyboard.press('Tab');
    await expect(exportButton).toBeFocused();
    expect(focused.outline).not.toBe(idle.outline);
    expect(await surface(exportButton)).toEqual(focused);

    await filter.press('Enter');
    const status = page.getByRole('button', { name: 'Status', exact: true });
    const teams = page.getByRole('button', { name: 'Teams', exact: true });
    const triggerGeometry = async (trigger: typeof filter) => {
      const { outline, outlineOffset, ...geometry } = await surface(trigger);
      return { ...geometry, focus: outline, focusOffset: outlineOffset };
    };
    expect(await triggerGeometry(status)).toEqual(await triggerGeometry(teams));
    await status.hover();
    const selectHover = await triggerGeometry(status);
    await teams.hover();
    expect(await triggerGeometry(teams)).toEqual(selectHover);
    await page.mouse.move(0, 0);
    await filter.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(status).toBeFocused();
    const selectFocus = await triggerGeometry(status);
    await page.keyboard.press('Tab');
    await expect(teams).toBeFocused();
    expect(await triggerGeometry(teams)).toEqual(selectFocus);

    await status.press('Enter');
    const statusList = page.getByRole('menu');
    await expect(statusList).toBeVisible();
    const openSelectBackground = (await surface(page.locator('.users-filter-form [aria-expanded=true]'))).background;
    expect(await statusList.getByRole('combobox').count()).toBe(0);
    const style = (item: typeof filter) => item.evaluate((element) => {
      const css = getComputedStyle(element);
      return [element.getBoundingClientRect().height, css.paddingInline, css.paddingBlock, css.borderRadius, css.fontSize, css.cursor];
    });
    const statusItem = statusList.getByRole('menuitemradio', { name: 'All statuses' });
    const compactRow = await style(statusItem);
    expect(compactRow[0]).toBe(width < 720 ? 44 : 32);
    expect(compactRow[3]).toBe('8px');
    const expectAligned = async (trigger: typeof filter, popup: typeof filter) => {
      const field = (await trigger.boundingBox())!;
      const overlay = (await popup.boundingBox())!;
      expect(Math.abs(overlay.x - field.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(overlay.x + overlay.width - field.x - field.width)).toBeLessThanOrEqual(1);
      expect(overlay.x).toBeGreaterThanOrEqual(0);
      expect(overlay.x + overlay.width).toBeLessThanOrEqual(width);
    };
    await expectAligned(page.locator('.users-filter-form [aria-expanded=true]'), statusList);
    await capture('status-select');
    await page.keyboard.press('Escape');
    await expect(statusList).toBeHidden();
    await expect(status).toBeFocused();

    await teams.press('Enter');
    const teamSelect = page.getByRole('dialog', { name: 'Search teams' });
    await expect(teamSelect.getByRole('combobox')).toBeFocused();
    expect((await surface(teams)).background).toBe(openSelectBackground);
    await expectAligned(teams, teamSelect);
    const teamOverlay = (await teamSelect.boundingBox())!;
    const searchField = (await teamSelect.locator('.ui-select-search-input').boundingBox())!;
    expect(searchField.x - teamOverlay.x).toBeCloseTo(4);
    expect(teamOverlay.x + teamOverlay.width - searchField.x - searchField.width).toBeCloseTo(4);
    expect(await style(teamSelect.getByRole('option', { name: 'All teams' }))).toEqual(compactRow);
    await capture('teams-select');
    await page.keyboard.press('Escape');

    canExport = false;
    await page.reload();
    await expect(page.getByText(member.name)).toBeVisible();
    await expect(exportButton).toHaveCount(0);
    const searchBounds = (await searchSurface.boundingBox())!;
    const filterBounds = (await filter.boundingBox())!;
    if (width <= 460) {
      expect(filterBounds.y).toBeGreaterThanOrEqual(searchBounds.y + searchBounds.height);
      expect(filterBounds.x).toBeCloseTo(searchBounds.x, 0);
    } else {
      expect(filterBounds.y).toBeCloseTo(searchBounds.y, 0);
    }
    await capture('without-export');
  });
}
