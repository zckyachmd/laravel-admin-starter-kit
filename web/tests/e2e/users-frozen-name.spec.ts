import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const [width, mode, theme] of [[1024, 'cursor', 'dark'], [1100, 'page', 'light'], [390, 'cursor', 'dark']] as const) {
  const compact = width < 500;
  test.describe(`${width}px ${mode} ${theme}`, () => {
    test.use({ viewport: { width, height: 840 }, hasTouch: compact, isMobile: compact, colorScheme: theme, reducedMotion: 'reduce' });

    test('Name stays in view while additional directory columns scroll', async ({ page }, info) => {
      test.setTimeout(60_000);
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(7), name: 'Directory operator', email: 'operator@example.test', navigation: { users: true } },
        meta: { account_preferences: { locale: 'en', theme } },
      } }));
      const rows = Array.from({ length: 15 }, (_, i) => ({
        id: fixtureId(i + 21), name: 'Demo Operator ' + (i + 1), email: 'operator-' + (i + 1) + '@example.test',
        is_admin: false, is_disabled: false, teams: [{ id: fixtureId(9), name: 'Field Operations' }],
        last_login_at: '2026-12-17T22:35:00Z', created_at: '2026-01-05T10:00:00Z',
      }));
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: rows, meta: { current_page: 1, last_page: 1, per_page: 25, total: rows.length, next_cursor: null,
          stats: { total: rows.length, active: rows.length, disabled: 0 }, teams: rows[0]!.teams },
      } }));
      await page.goto('/users?lang=en' + (mode === 'page' ? '&view=page' : ''));
      const table = page.getByRole('table', { name: 'User Directory' });
      const viewport = page.locator(mode === 'page' ? '.users-page-rows' : '.data-table-viewport');
      const nameHead = table.getByRole('columnheader', { name: 'Name', exact: true });
      const first = table.getByRole('row').nth(1);
      await expect(first.getByRole('rowheader')).toContainText('Demo Operator 1');
      const scroll = () => viewport.evaluate(el => ({ x: el.scrollLeft, y: el.scrollTop, max: el.scrollWidth - el.clientWidth }));
      expect((await scroll()).max).toBe(0);
      const widths = (): Promise<Record<string, number>> => table.locator('thead th').evaluateAll(headers => Object.fromEntries(headers.map(header => [
        header.getAttribute('data-column') ?? '', header.getBoundingClientRect().width,
      ])));
      const original = await widths();
      await page.getByRole('button', { name: 'Table columns' }).click();
      const options = page.getByRole('menu', { name: 'Table columns' });
      for (const label of ['Last login', 'Account created']) await options.getByRole('menuitemcheckbox', { name: label, exact: true }).click();
      await page.keyboard.press('Escape');
      const created = table.getByRole('columnheader', { name: 'Account created' });
      if (compact) {
        await expect(created).toBeHidden();
        expect((await scroll()).max).toBe(0);
        await expect(nameHead).not.toHaveCSS('position', 'sticky');
        await first.getByRole('button', { name: /Show details/ }).tap();
        await expect(table.locator('.data-table-expanded')).toContainText('Account created');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        return;
      }

      await expect(created).toBeVisible();
      const widened = await widths();
      for (const [column, initial] of Object.entries(original)) {
        expect(widened[column], column).toBeGreaterThanOrEqual(initial - 1);
      }
      expect(await nameHead.evaluate(node => getComputedStyle(node, '::after').content)).toBe('none');
      await expect(table.getByRole('columnheader', { name: 'Last login' })).toHaveCSS('white-space', 'nowrap');
      const identity = first.getByRole('rowheader');
      const geometry = () => viewport.evaluate(el => {
        const head = el.querySelector('thead [data-column=name]')!;
        const body = el.querySelector('tbody [data-column=name]')!;
        const created = el.querySelector('thead [data-column=created_at]')!;
        const frame = el.getBoundingClientRect();
        const bodyBox = body.getBoundingClientRect();
        const [x, y] = [bodyBox.right - 5, bodyBox.top + bodyBox.height / 2];
        return {
          head: head.getBoundingClientRect().x, name: bodyBox.x, nameWidth: bodyBox.width,
          created: created.getBoundingClientRect().x, createdWidth: created.getBoundingClientRect().width,
          viewport: frame.x, x, y,
          target: document.elementFromPoint(x, y)?.closest('[data-column]')?.getAttribute('data-column'),
          headFill: getComputedStyle(head).backgroundColor, bodyFill: getComputedStyle(body).backgroundColor,
          rowFill: getComputedStyle(body.parentElement!).backgroundColor,
        };
      });
      const before = await geometry();
      expect((await scroll()).max).toBeGreaterThan(50);
      expect(before.nameWidth).toBeGreaterThanOrEqual(194);
      expect(before.createdWidth).toBeGreaterThanOrEqual(145);
      await page.screenshot({ path: info.outputPath('at-start.png') });

      const box = (await viewport.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + 65);
      await page.mouse.wheel(430, 0);
      await expect.poll(async () => (await scroll()).x).toBeGreaterThan(50);
      const after = await geometry();
      expect(after.head).toBeCloseTo(before.head, 0);
      expect(after.name).toBeCloseTo(before.name, 0);
      expect(after.created).toBeLessThan(before.created - 50);
      expect(after.target).toBe('name');
      expect(after.headFill).not.toBe('rgba(0, 0, 0, 0)');
      expect(after.bodyFill).toBe(after.rowFill);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: info.outputPath('scrolled.png') });

      await viewport.evaluate(el => { el.scrollLeft = 0; });
      await nameHead.getByRole('button', { name: 'Name' }).focus();
      for (const header of ['Status', 'Last login', 'Account created']) {
        await page.keyboard.press('Tab');
        await expect(table.getByRole('columnheader', { name: header, exact: true }).getByRole('button')).toBeFocused();
      }
      await page.keyboard.press('Tab');
      const actions = first.getByRole('button', { name: /Actions for Demo Operator 1/ });
      await expect(actions).toBeFocused();
      const actionBox = (await actions.boundingBox())!;
      const nameBox = (await identity.boundingBox())!;
      expect(actionBox.x).toBeGreaterThan(nameBox.x + nameBox.width);
      expect(actionBox.x + actionBox.width).toBeLessThanOrEqual(box.x + box.width);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: 'View details' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(actions).toBeFocused();
      await page.mouse.move(box.x + box.width / 2, box.y + 65);
      await page.mouse.wheel(0, 220);
      await expect.poll(async () => (await scroll()).y).toBeGreaterThan(100);
      expect((await nameHead.boundingBox())!.y).toBeCloseTo(box.y, 0);
    });
  });
}
