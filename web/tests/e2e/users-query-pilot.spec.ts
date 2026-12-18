import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

function row(name: string, id = 42) {
  return { id: fixtureId(id), name, email: 'row@example.test', is_admin: false, is_disabled: false, teams: [] };
}

function directory(name: string, page = 1) {
  return { data: [row(name)], meta: {
    current_page: page, last_page: 3, per_page: 25, total: 52,
    next_cursor: null, prev_cursor: null,
  } };
}

async function seedIdentity(page: Page) {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
}

test('committing a newer server search cancels the old one and never paints its rows', async ({ page }) => {
  await seedIdentity(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let oldRequested = false;
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, async (route) => {
    const search = new URL(route.request().url()).searchParams.get('q');
    if (search === 'old query') {
      oldRequested = true;
      await held;
      await route.fulfill({ json: directory('Late row') }).catch(() => {});
    } else await route.fulfill({ json: directory(search === 'new query' ? 'New result' : 'Original row') });
  });
  await page.goto('/users?lang=en');
  const search = page.getByRole('textbox', { name: 'Search by name or email' });
  await expect(page.getByRole('rowheader', { name: /Original row/ })).toBeVisible();
  await search.fill('old query');
  await search.press('Enter');
  try {
    await expect.poll(() => oldRequested).toBe(true);
    await expect(page.getByRole('rowheader', { name: /Original row/ })).toHaveCount(0);
    const cancelled = page.waitForEvent('requestfailed', { predicate: (request) => new URL(request.url()).searchParams.get('q') === 'old query' });
    await search.fill('new query');
    await search.press('Enter');
    await cancelled;
    await expect(page.getByRole('rowheader', { name: /New result/ })).toBeVisible();
    release();
    await expect(page.getByRole('rowheader', { name: /Late row/ })).toHaveCount(0);
  } finally { release(); }
});

test('numbered page changes retain the confirmed footer and keep prior rows inert while loading', async ({ page }) => {
  await seedIdentity(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, async (route) => {
    const page = Number(new URL(route.request().url()).searchParams.get('page')) || 1;
    if (page === 2) await held;
    await route.fulfill({ json: directory(page === 2 ? 'Second page row' : 'First page row', page) });
  });
  await page.goto('/users?lang=en&view=page');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const picker = page.getByRole('button', { name: 'Go to page', exact: true });
  await expect(picker).toContainText('Page 1');
  await next.click();
  try {
    await expect(page).toHaveURL(/page=2/);
    await expect(next).toBeFocused();
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(picker).toContainText('Page 1');
    const pending = page.locator('.users-panel [inert][aria-busy=true]');
    await expect(pending.getByText('First page row')).toBeVisible();
    await expect(page.getByRole('button', { name: /Actions for First page row/ })).toHaveCount(0);
  } finally { release(); }
  await expect(picker).toContainText('Page 2');
  await expect(page.getByRole('rowheader', { name: /Second page row/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 780 });
  await picker.click();
  const jump = page.getByRole('spinbutton', { name: 'Go to page' });
  await expect(jump).toBeFocused();
  await jump.fill('3');
  await jump.press('Enter');
  await expect(picker).toContainText('Page 3');
  await expect(picker).toBeFocused();
});

test('the Users cache is discarded after an account switch and never shows old rows while fetching', async ({ page }) => {
  let account = 7;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(account), name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, async (route) => {
    if (account === 8) await held;
    await route.fulfill({ json: directory(account === 8 ? 'New account row' : 'Old account row') });
  });
  await page.goto('/users?lang=en');
  await expect(page.getByText('Old account row')).toBeVisible();
  account = 8;
  try {
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByText('Old account row')).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByText('New account row')).toBeVisible();
});

test('a rate-limited directory read does not retry on focus or reconnect', async ({ page }) => {
  await seedIdentity(page);
  let calls = 0;
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    calls++;
    return route.fulfill({ status: 429, headers: { 'Retry-After': '60' }, json: { message: 'Too many attempts.' } });
  });
  await page.goto('/users?lang=en');
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
  });
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  expect(calls).toBe(1);
});

test('a stale Users cursor retains the first rows and can only restart from page one manually', async ({ page }) => {
  await seedIdentity(page);
  const cursors: Array<string | null> = [];
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    cursors.push(cursor);
    if (cursor) return route.fulfill({ status: 422 });
    const first = directory(cursors.length === 1 ? 'Previous cursor rows' : 'Fresh first-page rows');
    return route.fulfill({ json: { ...first, meta: { ...first.meta, next_cursor: cursors.length === 1 ? 'old-cursor' : null } } });
  });
  await page.goto('/users?lang=en&q=retain');
  const old = page.getByText('Previous cursor rows', { exact: true });
  const restart = page.getByRole('button', { name: 'Reload from first results', exact: true });
  await expect(restart).toBeVisible();
  await expect(old).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('health:connection-restored')));
  expect(cursors).toEqual([null, 'old-cursor']);

  await restart.click();
  await expect(page.getByText('Fresh first-page rows', { exact: true })).toBeVisible();
  await expect(old).toHaveCount(0);
  expect(cursors).toEqual([null, 'old-cursor', null]);
  expect(new URL(page.url()).searchParams.get('q')).toBe('retain');
});
