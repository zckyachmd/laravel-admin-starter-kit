import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('nonmodal Users controls hand off wheel scrolling at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 520 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    const teams = Array.from({ length: 20 }, (_, i) => ({ id: fixtureId(i + 1), name: 'Team ' + (i + 1) }));
    const members = Array.from({ length: 25 }, (_, i) => ({ id: fixtureId(i + 100), name: 'QA user ' + (i + 1), email: 'fixture@example.test', teams: [teams[0]] }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: members, meta: { current_page: 1, last_page: 1, per_page: 25, total: 25, can_export: true, next_cursor: null,
        stats: { total: 25, active: 25, disabled: 0 }, teams },
    } }));
    await page.goto('/users?lang=en');
    const filter = page.getByRole('button', { name: /^Filter/ });
    await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
    if (width < 1024) await filter.click();
    else await expect(filter).toBeHidden();
    const scrolls = () => page.evaluate(() => ({ body: window.scrollY,
      main: document.querySelector('.portal-content')!.scrollTop,
      table: document.querySelector('.data-table-viewport')!.scrollTop,
      lock: document.body.getAttribute('data-scroll-locked'),
      list: document.querySelector('[cmdk-list]')?.scrollTop,
    }));
    const resetScroll = () => page.evaluate(() => {
      window.scrollTo(0, 0);
      document.querySelector('.portal-content')!.scrollTop = 0;
    });
    async function expectOuterScroll(selector: string, direction: 1 | -1, name: string) {
      const box = (await page.locator(selector).boundingBox())!;
      const x = box.x + box.width / 2;
      const y = await page.evaluate(({ x, top, bottom, selector }) => {
        const first = Math.max(1, Math.ceil(top) + 1);
        const last = Math.min(innerHeight - 1, Math.floor(bottom) - 1);
        for (let y = first; y <= last; y += 4) {
          if (document.elementFromPoint(x, y)?.closest(selector)) return y;
        }
        return null;
      }, { x, top: box.y, bottom: box.y + box.height, selector });
      expect(y, name).not.toBeNull();
      await page.mouse.move(x, y!);
      const before = await scrolls();
      expect(before.lock, name).toBeNull();
      // A separate wheel tick can start a new native scroll sequence after the
      // programmatic edge positioning. The page must move while still at that edge.
      let outerDelta = 0;
      for (let tick = 0; tick < 3 && outerDelta <= 0; tick++) {
        await page.mouse.wheel(0, 220 * direction);
        await page.waitForTimeout(250);
        const after = await scrolls();
        outerDelta = direction * (after.body + after.main - before.body - before.main);
      }
      expect(outerDelta, name).toBeGreaterThan(0);
    }
    const load = async (type: string) => {
      if (type === 'status') {
        await page.getByRole('button', { name: 'Status', exact: true }).click();
        return '[role=menu]';
      }
      if (type === 'teams') {
        await page.getByRole('button', { name: 'Teams', exact: true }).click();
        return '[cmdk-list]';
      }
      if (type === 'export') {
        await page.getByRole('button', { name: 'Export', exact: true }).click();
        return '[role=menu]';
      }
      const action = page.getByRole('button', { name: 'Actions for QA user 1', exact: true });
      await action.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await action.press('Enter');
      return '[role=menu]';
    };
    for (const type of ['status', 'teams', 'export', 'row']) {
      await resetScroll();
      const locator = await load(type);
      await expect(page.locator(locator)).toBeVisible();
      if (type === 'teams') await page.locator(locator).evaluate((node) => { node.scrollTop = node.scrollHeight; });
      await expectOuterScroll(locator, 1, type);
      await page.keyboard.press('Escape');
      await expect(page.locator(locator)).toBeHidden();
    }
    await resetScroll();
    // The compact fixture can already be at its page end when the table first
    // clears the sticky footer. Give the page content after the table to scroll into.
    if (width < 1024) await page.evaluate(() => {
      const remainingPage = document.createElement('div');
      remainingPage.setAttribute('aria-hidden', 'true');
      remainingPage.style.height = '400px';
      document.querySelector('main.portal-content')!.append(remainingPage);
      window.scrollTo(0, 180);
    });
    const viewport = page.locator('.data-table-viewport');
    await viewport.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await expect(viewport.getByText('All results loaded')).toBeVisible();
    await viewport.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await expectOuterScroll('.data-table-viewport', 1, 'end of the user table');

    await resetScroll();
    await viewport.evaluate((node) => { node.scrollTop = 0; });
    await page.evaluate(() => {
      const main = document.querySelector('.portal-content')!;
      if (main.scrollHeight > main.clientHeight) main.scrollTop = 90;
      else window.scrollTo(0, 180);
    });
    await expectOuterScroll('.data-table-viewport', -1, 'start of the user table');
  });
}
