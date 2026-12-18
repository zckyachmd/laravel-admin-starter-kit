import { fixtureId } from '../support/fixture-id';
import { expect, test, type Locator } from '../cross-app-test';

for (const [width, touch] of [[1440, false], [768, false], [768, true], [390, true], [320, true]] as const) {
  test.describe(width + 'px ' + (touch ? 'touch' : 'mouse'), () => {
    test.use({ hasTouch: touch, isMobile: touch });
    test('Directory v4 toolbar respects keyboard, popup geometry and permissions', async ({ page }, info) => {
      await page.setViewportSize({ width, height: 840 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
        meta: { account_preferences: { locale: 'en', theme: 'light' } },
      } }));
      const member = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
        teams: [{ id: fixtureId(3), name: 'Operations and Editorial for the International Support District' }] };
      let canExport = true;
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_export: canExport,
          stats: { total: 1, active: 1, disabled: 0 }, teams: member.teams },
      } }));
      await page.goto(`/users?lang=en&team_id=${fixtureId(3)}`);
      const activate = (locator: Locator) => touch ? locator.tap() : locator.click();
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
      if (compact) {
        const filterBox = (await filter.boundingBox())!;
        const exportBox = (await exportButton.boundingBox())!;
        const columnsBox = (await columnButton.boundingBox())!;
        expect(exportBox.x - (filterBox.x + filterBox.width)).toBeCloseTo(8, 0);
        expect(columnsBox.x - (exportBox.x + exportBox.width)).toBeCloseTo(8, 0);
        for (const button of [filter, exportButton, columnButton]) {
          expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        }
      }
      const idle = await surface(exportButton);
      expect(idle.height).toBeGreaterThanOrEqual(44);
      expect(idle.radius).toBe('14px');
      expect((await surface(columnButton)).radius).toBe(idle.radius);
      expect(await searchSurface.evaluate((node) => getComputedStyle(node).borderRadius)).toBe(idle.radius);
      await capture('idle');

      if (compact) {
        if (!touch) {
          await filter.hover();
          expect((await surface(filter)).background).not.toBe(idle.background);
        }
        await activate(filter);
        await expect(filter).toHaveAttribute('aria-expanded', 'true');
      }
      await expect(filterRegion).toBeVisible();
      await expect(status).toBeVisible();
      await expect(teams).toBeVisible();
      expect((await surface(status)).radius).toBe((await surface(teams)).radius);
      expect((await surface(status)).height).toBe((await surface(teams)).height);
      const metrics = (locator: Locator) => locator.evaluate((node) => {
        const css = getComputedStyle(node);
        const primaries = Array.from(node.querySelectorAll(':scope > svg')).filter((icon) => icon.getBoundingClientRect().width > 0);
        return {
          height: node.getBoundingClientRect().height, font: css.fontSize, weight: css.fontWeight,
          line: css.lineHeight, border: css.borderBlockStartWidth, color: css.borderBlockStartColor, radius: css.borderRadius,
          iconWidths: primaries.map((icon) => icon.getBoundingClientRect().width),
        };
      });
      const actualButtons = [exportButton, columnButton, status, teams, ...(compact ? [filter] : [])];
      const searchMetrics = await metrics(searchSurface);
      expect(searchMetrics).toMatchObject({ height: 44, font: '14px', weight: '600', line: '20px', border: '1px', radius: '14px', iconWidths: [16] });
      for (const button of actualButtons) {
        const { iconWidths, ...geometry } = await metrics(button);
        expect({ ...geometry, iconWidths: [16] }).toEqual(searchMetrics);
        expect(iconWidths.every((value) => value === 14 || value === 16)).toBe(true);
      }
      await expect(search).toHaveCSS('font-size', touch || width <= 720 ? '16px' : '14px');
      await expect(search).toHaveCSS('line-height', '20px');
      await expect(search).toHaveCSS('font-weight', '400');
      expect((await search.boundingBox())!.height).toBe(44);

      const table = page.getByRole('table', { name: 'User Directory' });
      await expect(table.getByRole('rowheader', { name: /Nara Lestari/ })).toBeVisible();
      const headers = await table.evaluate((node) => {
        const rail = node.querySelector('thead tr')!.getBoundingClientRect();
        const row = node.querySelector('tbody tr')!;
        const columns = Array.from(node.querySelectorAll('thead th')).filter((head) => getComputedStyle(head).display !== 'none');
        return {
          height: rail.height,
          columns: columns.map((head) => {
            const col = head.getAttribute('data-column')!;
            const cell = row.querySelector('[data-column=' + col + ']')!.getBoundingClientRect();
            const headBox = head.getBoundingClientRect();
            const textStyle = getComputedStyle(head);
            const label = head.querySelector('button > span, .users-actions-heading') ?? head;
            const range = document.createRange();
            range.selectNodeContents(label);
            const bounds = range.getBoundingClientRect();
            const compactActions = col === 'actions' && getComputedStyle(label).clipPath !== 'none';
            return {
              col, font: textStyle.fontSize, line: textStyle.lineHeight, weight: textStyle.fontWeight, xDelta: headBox.left - cell.left, widthDelta: headBox.width - cell.width,
              centerDelta: compactActions ? 0 : bounds.top + bounds.height / 2 - (rail.top + rail.height / 2),
              lines: compactActions ? 0 : range.getClientRects().length,
            };
          }),
        };
      });
      expect(headers.height).toBe(44);
      for (const col of headers.columns) {
        expect(Math.abs(col.xDelta), col.col).toBeLessThanOrEqual(1);
        expect(Math.abs(col.widthDelta), col.col).toBeLessThanOrEqual(1);
        expect(Math.abs(col.centerDelta), col.col).toBeLessThanOrEqual(2);
        expect(col.lines, col.col).toBeLessThanOrEqual(1);
        expect(col, col.col).toMatchObject({ font: '13px', line: '18px', weight: '650' });
      }
      const actionsHeader = table.getByRole('columnheader', { name: 'Actions' });
      await expect(actionsHeader).toBeVisible();
      const sort = table.getByRole('button', { name: 'Name', exact: true });
      expect((await sort.boundingBox())!.height).toBe(44);
      if (!touch) {
        const ordinaryRow = table.locator('tbody > tr').first();
        const shade = () => ordinaryRow.locator('th').evaluate(node => getComputedStyle(node, '::before').backgroundColor);
        await page.mouse.move(0, 0);
        const idleRow = await shade();
        await ordinaryRow.getByRole('cell').first().hover();
        expect(await shade()).not.toBe(idleRow);
        await capture('body-hover');
        await sort.hover();
        await expect(sort).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(sort.locator('span')).toHaveCSS('text-decoration-line', 'underline');
        await capture('sort-hover');
      }
      expect((await table.getByRole('button', { name: /Actions for Nara Lestari/ }).boundingBox())!.height).toBe(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await capture('filters');
      if (compact) await activate(filter);

      await activate(exportButton);
      await expect(menu).toBeVisible();
      const rowHeight = touch || width < 720 ? 44 : 36;
      const items = async (popup: Locator, selector: string) => {
        for (const row of await popup.locator(selector).all()) {
          await expect(row).toHaveCSS('min-block-size', rowHeight + 'px');
          await expect(row).toHaveCSS('font-size', '14px');
          await expect(row).toHaveCSS('line-height', '20px');
          await expect(row).toHaveCSS('border-radius', '8px');
        }
        const box = (await popup.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(7.5);
        expect(box.x + box.width).toBeLessThanOrEqual(width - 7.5);
        return box;
      };
      const exportFrame = await items(menu, '[role=menuitem]');
      expect(Math.abs(exportFrame.x + exportFrame.width - (await exportButton.boundingBox())!.x - (await exportButton.boundingBox())!.width)).toBeLessThanOrEqual(1);
      const [radius, inset, itemRadius] = await cornerParity(menu, '[role=menuitem]');
      expect(radius).toBe(12);
      expect(itemRadius).toBe(Math.max(0, radius - inset));
      expect((await surface(exportButton)).background).not.toBe(idle.background);
      await capture('export-open');
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(exportButton).toBeFocused();

      await columnButton.press('Enter');
      const columns = page.getByRole('menu', { name: 'Table columns' });
      await expect(columns).toBeVisible();
      await expect(columns.getByRole('menuitemcheckbox')).toHaveCount(6);
      const columnsFrame = await items(columns, '[role=menuitemcheckbox]');
      expect(Math.abs(columnsFrame.width - exportFrame.width)).toBeLessThanOrEqual(1);
      await capture('columns-open');
      await page.keyboard.press('Escape');
      await expect(columns).toBeHidden();
      await expect(columnButton).toBeFocused();

      await page.mouse.move(0, 0);
      await search.focus();
      await page.keyboard.press('Tab');
      await expect(searchSurface.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0);
      if (compact) {
        await expect(filter).toBeFocused();
        await page.keyboard.press('Tab');
      } else {
        await expect(teams).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(status).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(filterRegion.getByRole('button', { name: 'Roles', exact: true })).toBeFocused();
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
      await items(statusList, '[role=menuitemradio]');
      expect((await statusItem.boundingBox())!.height).toBe(rowHeight);
      await expect(statusItem).toHaveCSS('border-radius', '8px');
      await aligned(status, statusList);
      const statusHover = await statusList.locator('[data-highlighted]').evaluate(node => getComputedStyle(node).backgroundColor);
      await capture('status-select');
      await page.keyboard.press('Escape');
      await expect(statusList).toBeHidden();
      await expect(status).toBeFocused();

      await teams.press('Enter');
      const teamSelect = page.getByRole('dialog', { name: 'Search teams' });
      await expect(teamSelect.getByRole('combobox')).toBeFocused();
      await aligned(teams, teamSelect);
      await items(teamSelect, '[role=option]');
      await expect(teamSelect.locator('[cmdk-item][data-selected=true]')).toHaveCSS('background-color', statusHover);
      const frame = (await teamSelect.boundingBox())!;
      const searchField = (await teamSelect.locator('.ui-select-search-input').boundingBox())!;
      expect(searchField.x - frame.x).toBeCloseTo(4, 0);
      expect(frame.x + frame.width - searchField.x - searchField.width).toBeCloseTo(4, 0);
      await expect(teamSelect.getByRole('option', { name: 'All teams' })).toHaveCSS('border-radius', '8px');
      await capture('teams-select');
      await page.keyboard.press('Escape');

      if (compact) await activate(filter);
      await search.fill('Nara');
      await expect(page).toHaveURL(/q=Nara/);
      const clearSearch = searchSurface.getByRole('button', { name: 'Clear search' });
      await clearSearch.hover();
      await expect(clearSearch).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      expect((await clearSearch.boundingBox())!).toMatchObject({ width: 44, height: 44 });
      await search.focus();
      await expect(searchSurface).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Tab');
      await expect(clearSearch).toBeFocused();
      await expect(clearSearch).toHaveCSS('outline-style', 'solid');
      await expect(searchSurface).toHaveCSS('outline-style', 'none');
      const clearBox = (await clearSearch.boundingBox())!;
      await page.mouse.move(clearBox.x + clearBox.width / 2, clearBox.y + clearBox.height / 2);
      await page.mouse.down();
      await expect(clearSearch).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await capture('clear-search-keyboard');
      await page.mouse.up();
      await expect(search).not.toBeFocused();
      await expect(search).toHaveValue('');
      await expect(page).not.toHaveURL(/q=Nara/);

      await expect(actionsHeader.getByRole('button')).toHaveCount(0);
      await expect(actionsHeader).not.toHaveAttribute('aria-sort');
      await expect(table.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending');
      await activate(sort);
      await expect(table.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'descending');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await sort.press('Enter');
      await expect(table.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending');
      await expect(sort).toBeFocused();

      canExport = false;
      await page.reload();
      await expect(page.getByText(member.name)).toBeVisible();
      await expect(exportButton).toHaveCount(0);
      await expect(columnButton).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width === 320) {
        const filterBox = (await filter.boundingBox())!;
        const columnsBox = (await columnButton.boundingBox())!;
        const searchBox = (await searchSurface.boundingBox())!;
        expect(columnsBox.width).toBe(44);
        expect(columnsBox.height).toBe(44);
        expect(columnsBox.x - filterBox.x - filterBox.width).toBeCloseTo(8, 0);
        expect(columnsBox.x + columnsBox.width).toBeCloseTo(searchBox.x + searchBox.width, 0);
      }
      await capture('without-export');

      if (width === 1440) {
        canExport = true;
        await page.setViewportSize({ width: 1024, height: 840 });
        await page.reload();
        await expect(exportButton).toBeVisible();
        const directory = page.locator('.users-directory');
        const before = (await directory.boundingBox())!.width;
        await expect(page.locator('.data-table thead tr')).toHaveCSS('height', '44px');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
        await capture('1024-sidebar-expanded');
        await page.getByRole('button', { name: 'Collapse sidebar' }).click();
        await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
        expect((await directory.boundingBox())!.width).toBeGreaterThan(before);
        await expect(page.locator('.data-table thead tr')).toHaveCSS('height', '44px');
        expect((await searchSurface.boundingBox())!.height).toBe(44);
        expect((await columnButton.boundingBox())!.height).toBe(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
        await capture('1024-sidebar-collapsed');
      }
    });
  });
}
