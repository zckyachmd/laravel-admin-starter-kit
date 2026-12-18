import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('user directory scroll, search filter and drawer at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    const account = (id: number) => ({
      id: fixtureId(id), name: id === 1 ? 'Nara Lestari' : 'Fixture User ' + id, email: 'user' + id + '@example.test',
      is_admin: false, is_disabled: false, teams: [{ id: fixtureId(3), name: 'Operasional' }],
      security: { email_verified: true, passkey_configured: true, totp_configured: false },
    });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    const filterRequests: string[] = [];
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
      const query = new URL(route.request().url()).searchParams;
      if (query.has('team_id') || query.has('status')) filterRequests.push(query.toString());
      const data = Array.from({ length: query.has('team_id') ? 1 : 22 }, (_, i) => account(i + 1));
      return route.fulfill({ json: { data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length,
        next_cursor: null, prev_cursor: null, teams: [{ id: fixtureId(3), name: 'Operasional' }, { id: fixtureId(4), name: 'Editorial' }] } } });
    });
    await page.route(`**/api/v1/users/${fixtureId(1)}`, (route) => route.fulfill({ json: { data: account(1) } }));
    await page.goto('/users?lang=en');
    const region = page.getByRole('region', { name: 'User Directory' });
    await expect(region.getByRole('rowheader')).toHaveCount(22);
    await expect(region.getByText('All results loaded')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('directory.png'), animations: 'disabled' });
    await region.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect(region.getByText('All results loaded')).toBeVisible();
    const filterToggle = page.getByRole('button', { name: /^Filter/ });
    if (width < 720) await filterToggle.click();
    const filter = page.getByRole('region', { name: 'Directory filters' });
    await expect(filter.getByText('Sort', { exact: true })).toHaveCount(0);
    await expect(filter.getByRole('heading', { name: 'Directory filters' })).toHaveClass('sr-only');
    const clearFilters = page.getByRole('button', { name: 'Clear filters', exact: true });
    const selectedFilters = page.getByRole('group', { name: 'Active filters' });
    const filterHeight = (await filter.boundingBox())!.height;
    await expect(clearFilters).toHaveCount(0);
    await expect(selectedFilters).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Table mode' })).toHaveCount(0);
    const team = filter.getByRole('button', { name: 'Teams', exact: true });
    await team.click();
    const search = page.getByRole('combobox', { name: 'Search teams' });
    await expect(search).toBeFocused();
    await search.fill('not a team');
    await expect(page.getByText('No teams found.')).toBeVisible();
    await search.press('Escape');
    await expect(search).toHaveCount(0);
    await expect(filter).toBeVisible();
    await expect(team).toBeFocused();
    await team.press('Enter');
    const popup = page.getByRole('dialog', { name: 'Search teams' });
    await expect(popup).toBeVisible();
    const bounds = await popup.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await search.fill('Oper');
    expect(filterRequests).toHaveLength(0);
    await page.screenshot({ path: info.outputPath('team-search.png'), animations: 'disabled' });
    await expect(popup.getByRole('option', { name: 'Editorial' })).toHaveCount(0);
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(filter.getByRole('button', { name: 'Apply filters' })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`team_id=${fixtureId(3)}`));
    await expect(region.getByRole('rowheader')).toHaveCount(1);
    await expect(selectedFilters.getByRole('button', { name: 'Remove filter: Operasional' })).toHaveAttribute('data-slot', 'badge');
    await expect(clearFilters).toHaveText('Clear filters');
    const clearBox = await clearFilters.boundingBox();
    if (width < 720) {
      expect(clearBox!.width).toBeGreaterThanOrEqual(44);
      expect(clearBox!.height).toBeGreaterThanOrEqual(44);
    }
    expect((await filter.boundingBox())!.height).toBeCloseTo(filterHeight, 0);
    await page.locator('.users-panel').screenshot({ path: info.outputPath('filter-selected.png'), animations: 'disabled' });
    expect(filterRequests).toHaveLength(1);
    await expect(region.getByText('All results loaded')).toHaveCount(0);
    const action = region.getByRole('button', { name: /actions.*Nara Lestari/i });
    const border = () => action.evaluate((element) => getComputedStyle(element, '::before').borderTopWidth);
    if (width < 620) expect(await border()).toBe('0px');
    await action.click();
    if (width < 620) {
      await expect(action).toHaveAttribute('aria-expanded', 'true');
      expect(await border()).toBe('0px');
    }
    await page.getByRole('menuitem', { name: /detail/i }).click();
    const drawer = page.getByRole('dialog', { name: 'User details' });
    await expect(drawer.getByRole('heading', { name: 'Nara Lestari' })).toBeVisible();
    expect(Math.round((await drawer.boundingBox())!.width)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('drawer.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.pathname.endsWith('/users') && url.searchParams.get('team_id') === fixtureId(3));
    if (width < 720) await expect(filterToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(filter).toBeVisible();
    const status = filter.getByRole('button', { name: 'Status', exact: true });
    await clearFilters.focus();
    await clearFilters.press('Enter');
    await expect(page).not.toHaveURL(/team_id=/);
    await expect(clearFilters).toHaveCount(0);
    await expect(status).toBeFocused();
    await expect(selectedFilters).toHaveCount(0);
    await expect(page.locator('.users-toolbar-summary')).toHaveCount(0);
    await expect(page.locator('[data-slot="directory-result-count"]')).toContainText('22');
    await expect(team.getByText(width < 720 ? 'All teams' : 'Teams', { exact: true })).toBeVisible();

    await status.click();
    // Freeze the debounce so Clear always beats the pending navigation.
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 50));
    await page.getByRole('menuitemradio', { name: 'Active', exact: true }).press('Enter');
    await clearFilters.press('Enter');
    await page.clock.fastForward(300);
    await page.clock.resume();
    await expect(page).not.toHaveURL(/status=/);
    expect(filterRequests).toHaveLength(1);
    await expect(selectedFilters).toHaveCount(0);
  });
}
