import { expect, test, type Page } from '../cross-app-test';
import { fixtureId } from '../support/fixture-id';

async function openDirectory(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/users?lang=en');
}

const user = (i: number) => ({
  id: fixtureId(i), name: 'Fixture Person ' + i, email: 'u' + i + '@example.test', is_admin: false, platform_role: null,
  is_disabled: false, status_revision: 0, teams: [], security: { email_verified: true, passkey_configured: false },
});

function fixtureMeta(size: number, current = 1) {
  return { current_page: current, last_page: Math.ceil(60 / size), per_page: size, total: 60,
    can_change_status: true, custom_role_assignment_available: false,
    teams: [], stats: { total: 60, active: 60, disabled: 0, requires_setup: 0 } };
}

test('desktop scroll appends once without resizing, de-duplicates, and clears a committed server search', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const requests: URLSearchParams[] = [];
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params);
    if (params.get('page') === '1' && params.get('q') === 'Fixture') {
      expect(params.get('pagination')).toBeNull();
      return route.fulfill({ json: { data: [user(60)], meta: { ...fixtureMeta(25), total: 1, last_page: 1 } } });
    }
    expect(params.get('pagination')).toBe('cursor');
    expect(params.get('page')).toBeNull();
    const cursor = params.get('cursor');
    const items = params.get('q') ? [user(60)] : cursor === 'second' ? [user(25), user(26)] : Array.from({ length: 25 }, (_, i) => user(i + 1));
    return route.fulfill({ json: { data: items,
      meta: { ...fixtureMeta(25), next_cursor: cursor || params.get('q') ? null : 'second', prev_cursor: null } } });
  });
  await openDirectory(page);
  const viewport = page.getByRole('region', { name: 'User Directory' });
  await expect(viewport.getByRole('rowheader')).toHaveCount(25);
  await expect(page.locator('.data-table-pager')).toHaveCount(0);
  await expect(viewport.getByText('All results loaded')).toHaveCount(0);
  const viewportHeight = (await viewport.boundingBox())!.height;
  await viewport.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(viewport.getByRole('rowheader')).toHaveCount(26);
  await viewport.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  const endNote = viewport.getByText('All results loaded');
  await expect(endNote).toBeVisible();
  await expect(viewport.locator('.data-table-scroll-end')).toHaveCSS('border-block-start-width', '1px');
  await expect.poll(() => viewport.evaluate(element => {
    const row = element.querySelector('tbody tr:last-child')!;
    const note = element.querySelector('.data-table-scroll-end span')!;
    const noteRect = note.getBoundingClientRect();
    return noteRect.top >= row.getBoundingClientRect().bottom &&
      noteRect.bottom <= element.getBoundingClientRect().bottom;
  })).toBe(true);
  expect((await viewport.boundingBox())!.height).toBe(viewportHeight);
  expect(requests.filter((request) => request.get('cursor') === 'second')).toHaveLength(1);
  const search = page.getByRole('textbox', { name: 'Search by name or email' });
  await search.fill('Fixture Person 60');
  await search.press('Enter');
  await expect(page).toHaveURL(/q=Fixture/);
  await expect(viewport.getByRole('rowheader')).toHaveCount(1);
  await expect(viewport.getByText('All results loaded')).toHaveCount(0);
  const shortHeight = (await viewport.boundingBox())!.height;
  expect(shortHeight).toBeGreaterThanOrEqual(105);
  expect(shortHeight).toBeLessThanOrEqual(120);
  expect(shortHeight).toBeLessThan(viewportHeight);
  expect(await viewport.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  const readsBeforeClear = requests.length;
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(viewport.getByRole('rowheader')).toHaveCount(26);
  expect(requests).toHaveLength(readsBeforeClear);
  await page.goto('/users?lang=en&view=page&q=Fixture');
  const shortPage = page.locator('.users-page-rows');
  await expect(shortPage.getByRole('rowheader')).toHaveCount(1);
  expect((await shortPage.boundingBox())!.height).toBe(shortHeight);
});

test('compact mobile pagination keeps the default size and supports page-boundary and keyboard jumps', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const size = Number(params.get('per_page')) || 25;
    const current = Number(params.get('page')) || 1;
    const items = Array.from({ length: Math.min(size, 60 - (current - 1) * size) }, (_, index) => user((current - 1) * size + index + 1));
    return route.fulfill({ json: { data: items,
      meta: { ...fixtureMeta(size, current), ...(params.get('pagination') === 'cursor' ? { next_cursor: null, prev_cursor: null } : {}) } } });
  });
  await openDirectory(page);
  await expect(page.getByRole('combobox', { name: 'Table mode' })).toHaveCount(0);
  await page.goto('/users?lang=en&view=page');
  const pageSize = page.getByRole('combobox', { name: 'Rows per page' });
  await expect(pageSize).toHaveValue('25');
  const nextBox = await page.getByRole('button', { name: 'Next', exact: true }).boundingBox();
  expect(nextBox?.width).toBeGreaterThanOrEqual(44);
  expect(nextBox?.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('button', { name: 'Last page' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Go to page' }).click();
  await page.getByRole('button', { name: 'Last page' }).click();
  await expect(page).toHaveURL(/page=3/);
  await page.getByRole('button', { name: 'Go to page' }).click();
  const jump = page.getByRole('spinbutton', { name: 'Go to page' });
  await expect(jump).toHaveValue('3');
  await jump.fill('2');
  await jump.press('Enter');
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole('rowheader', { name: /Fixture Person 26/ })).toBeVisible();
  await pageSize.selectOption('10');
  await expect(page).toHaveURL((url) => url.searchParams.get('per_page') === '10' && !url.searchParams.has('page'));
  await expect(page.getByRole('rowheader')).toHaveCount(10);
  await expect(page.getByText('Showing 1–10 of 60')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test.describe('touch pagination', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 780 } });

  test('Indonesian pagination with a long page count fits without shrinking touch targets', async ({ page }) => {
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [user(23)], meta: { ...fixtureMeta(10, 3), last_page: 10_000, total: 100_000 },
    } }));
    await openDirectory(page);
    await page.goto('/users?lang=id&view=page&page=3&per_page=10');
    const pager = page.locator('.data-table-pager');
    await expect(pager.getByRole('button', { name: 'Lompat ke halaman' })).toHaveAccessibleDescription('3 dari 10.000');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const next = pager.getByRole('button', { name: 'Berikutnya' });
    const box = await next.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  });
});
