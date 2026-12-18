import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

function gate() {
  let release!: () => void;
  const untilReleased = new Promise<void>((resolve) => { release = resolve; });
  return { untilReleased, release };
}

for (const width of [320, 1440]) {
  test('clearing the Users toolbar does not collapse its controls at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    const { untilReleased: allowReset, release: releaseReset } = gate();
    let resetting = 0;
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const target = width === 320 ? !params.has('q') : !params.has('status');
      if (target) {
        resetting++;
        await allowReset;
      }
      return route.fulfill({ json: {
        data: [{ id: fixtureId(target ? 22 : 11), name: target ? 'Current results' : 'Previous results', email: 'fixture@example.test' }],
        meta: { current_page: 1, last_page: 1, per_page: 25, total: target ? 2 : 1, can_export: width === 320 || !target, next_cursor: null,
          stats: { total: 3, active: 2, disabled: 1 }, teams: [] },
      } });
    });
    try {
      await page.goto('/users?lang=en&q=Previous&status=active');
      const input = page.getByRole('textbox', { name: 'Search by name or email' });
      const exportButton = page.getByRole('button', { name: 'Export', exact: true });
      const columnsButton = page.getByRole('button', { name: 'Table columns', exact: true });
      await expect(page.getByRole('rowheader', { name: /Previous results/ })).toBeVisible();
      const exportBox = await exportButton.boundingBox();
      const columnsBox = await columnsButton.boundingBox();
      const inputBox = await input.boundingBox();
      const clear = width === 320
        ? page.getByRole('button', { name: 'Clear search' })
        : page.getByRole('button', { name: 'Clear filters' });
      await clear.hover();
      await page.mouse.down();
      if (width === 320) {
        await expect(clear).not.toBeFocused();
        await expect(page.locator('.users-search')).toHaveCSS('outline-style', 'none');
      }
      await page.mouse.up();
      await expect.poll(() => resetting).toBe(1);
      await expect(exportButton).toBeDisabled();
      await expect(page.getByRole('rowheader')).toHaveCount(0);
      await exportButton.press('Enter');
      await expect(page.getByRole('menu')).toHaveCount(0);
      const count = page.locator('[data-slot=directory-result-count]');
      await expect(count).toBeEmpty();
      expect(await exportButton.boundingBox()).toEqual(exportBox);
      expect(await columnsButton.boundingBox()).toEqual(columnsBox);
      // The clear icon can free input width, but the field cannot move or change height.
      expect(await input.boundingBox()).toMatchObject({ x: inputBox?.x, y: inputBox?.y, height: inputBox?.height });
      await expect(input).not.toBeFocused();
      await expect(input).toHaveValue(width === 320 ? '' : 'Previous');
      const params = new URL(page.url()).searchParams;
      expect(params.get('q')).toBe(width === 320 ? null : 'Previous');
      expect(params.get('status')).toBe(width === 320 ? 'active' : null);
      releaseReset();
      await expect(page.getByRole('rowheader', { name: /Current results/ })).toBeVisible();
      await expect(page.getByRole('rowheader', { name: /Previous results/ })).toHaveCount(0);
      await expect(count).toHaveText('2 results');
      if (width === 320) await expect(exportButton).toBeEnabled();
      else await expect(exportButton).toHaveCount(0);
    } finally {
      releaseReset();
    }
  });
}

test('a late search response cannot replace the cleared directory', async ({ page }) => {
  const { untilReleased: allowSearch, release: releaseSearch } = gate();
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, async (route) => {
    const old = new URL(route.request().url()).searchParams.has('q');
    if (old) await allowSearch;
    await route.fulfill({ json: {
      data: [{ id: fixtureId(old ? 2 : 1), name: old ? 'Late results' : 'Current results', email: 'fixture@example.test' }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: old ? 9 : 1, next_cursor: null, teams: [] },
    } });
  });
  try {
    await page.goto('/users?lang=en');
    const current = page.getByRole('rowheader', { name: /Current results/ });
    await expect(current).toBeVisible();
    const inFlight = page.waitForRequest(/\/api\/v1\/users\?.*q=old/);
    await page.getByRole('textbox', { name: 'Search by name or email' }).fill('old');
    const request = await inFlight;
    const aborted = page.waitForEvent('requestfailed', { predicate: (candidate) => candidate === request });
    await page.getByRole('button', { name: 'Clear search' }).click();
    await aborted;
    await expect(current).toBeVisible();
    releaseSearch();
    await expect(page.getByRole('rowheader', { name: /Late results/ })).toHaveCount(0);
    await expect(page.locator('[data-slot=directory-result-count]')).toHaveText('1 result');
    await expect(page).not.toHaveURL(/q=/);
  } finally {
    releaseSearch();
  }
});
