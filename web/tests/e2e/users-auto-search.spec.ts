import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

async function mockDirectory(page: Page) {
  const reads: Array<URLSearchParams> = [];
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    reads.push(params);
    return route.fulfill({ json: {
      data: [{ id: fixtureId(42), name: 'Synthetic Member', email: 'member@example.test', is_admin: false, is_disabled: false, teams: [] }],
      meta: { current_page: Number(params.get('page') ?? 1), last_page: 3, per_page: 25, total: 60, next_cursor: null,
        stats: { total: 60, active: 60, disabled: 0, requires_setup: 0 }, teams: [{ id: fixtureId(3), name: 'Operations' }] },
    } });
  });
  return reads;
}

for (const width of [320, 390, 1440]) {
  test(`Users search auto-applies and clears at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    const reads = await mockDirectory(page);
    await page.goto(`/users?lang=en&view=page&page=3&team_id=${fixtureId(3)}&sort=name_desc`);
    const area = page.getByRole('search', { name: 'User Directory' });
    const input = area.getByRole('textbox', { name: 'Search by name or email' });
    await expect(page.getByRole('rowheader', { name: /Synthetic Member/ })).toBeVisible();
    await expect(area.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0);

    const count = reads.length;
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1_000)));
    await input.fill('first draft');
    await page.clock.runFor(100);
    await input.fill('Newest draft');
    await page.clock.runFor(249);
    expect(reads).toHaveLength(count);
    await page.clock.runFor(1);
    await page.clock.resume();
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Newest draft');
    await expect.poll(() => reads.filter((params) => params.has('q')).map((params) => params.get('q'))).toEqual(['Newest draft']);
    await expect(input).toBeFocused();
    const query = new URL(page.url()).searchParams;
    expect(query.has('page')).toBe(false);
    expect(query.get('view')).toBe('page');
    expect(query.get('team_id')).toBe(fixtureId(3));
    expect(query.get('sort')).toBe('name_desc');
    await expect.poll(() => reads.at(-1)?.get('page')).toBe('1');

    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1_000)));
    await input.fill('cancel this draft');
    await area.getByRole('button', { name: 'Clear search' }).click();
    await page.clock.runFor(300);
    await page.clock.resume();
    await expect(page).not.toHaveURL(/q=/);
    await expect(input).toHaveValue('');
    await expect(input).not.toBeFocused();
    expect(reads.some((params) => params.get('q') === 'cancel this draft')).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('Users search waits for IME and combines concurrent filter changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 840 });
  const reads = await mockDirectory(page);
  await page.goto('/users?lang=en');
  const input = page.getByRole('textbox', { name: 'Search by name or email' });
  await expect(page.getByRole('rowheader', { name: /Synthetic Member/ })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1_000)));

  await input.dispatchEvent('compositionstart');
  await input.fill('日本');
  await input.press('Enter');
  await page.clock.runFor(600);
  expect(reads.some((params) => params.has('q'))).toBe(false);

  await input.dispatchEvent('compositionend', { data: '日本' });
  await page.clock.runFor(100);
  await page.getByRole('button', { name: 'Status', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Active', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Clear filters', exact: true })).toHaveCount(0);
  await page.clock.runFor(150);
  await page.clock.resume();
  await expect.poll(() => {
    const query = new URL(page.url()).searchParams;
    return [query.get('q'), query.get('status')];
  }).toEqual(['日本', 'active']);
  await expect.poll(() => reads.filter((params) => params.has('q')).map((params) => [params.get('q'), params.get('status')]))
    .toEqual([['日本', 'active']]);
  await expect(input).not.toBeFocused();
  await expect(page.getByRole('button', { name: 'Clear search' })).not.toBeFocused();
  await expect(page.getByRole('button', { name: 'Clear filters', exact: true })).toBeVisible();
});

test.describe('Users search touchscreen focus', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const width of [320, 390]) {
    test(`prefilled search stays neutral and clear does not refocus at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 840 });
      await mockDirectory(page);
      await page.goto('/users?lang=en&q=Nara');
      const area = page.getByRole('search', { name: 'User Directory' });
      const input = area.getByRole('textbox', { name: 'Search by name or email' });
      const clear = area.getByRole('button', { name: 'Clear search' });
      await expect(page.getByRole('rowheader', { name: /Synthetic Member/ })).toBeVisible();
      await expect(input).toHaveValue('Nara');
      await expect(input).not.toBeFocused();
      await expect(clear).not.toBeFocused();
      await expect(clear).toHaveCSS('outline-style', 'none');
      await page.screenshot({ path: info.outputPath('clear-search-neutral.png'), animations: 'disabled' });

      await input.tap();
      await expect(input).toBeFocused();
      await clear.tap();
      await expect(input).toHaveValue('');
      await expect(input).not.toBeFocused();
      await expect(clear).toHaveCount(0);
      await expect(page).not.toHaveURL(/q=/);

      await input.fill('Synthetic');
      await expect(page).toHaveURL(/q=Synthetic/);
      await expect(input).toBeFocused();
      await expect(clear).not.toBeFocused();
      await input.press('Tab');
      await expect(clear).toBeFocused();
      await expect(clear).toHaveCSS('outline-style', 'solid');
      await page.screenshot({ path: info.outputPath('clear-search-keyboard.png'), animations: 'disabled' });
      await clear.press('Enter');
      await expect(input).toHaveValue('');
      await expect(input).toBeFocused();
      await expect(clear).toHaveCount(0);
      await expect(page).not.toHaveURL(/q=/);
    });
  }
});
