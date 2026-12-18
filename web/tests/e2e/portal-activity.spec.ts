import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const moduleLabels = {
  dashboard: ['Dashboard', 'Dasbor'],
  users: ['Users', 'Pengguna'],
  account: ['Account', 'Akun'],
  settings: ['Instance Settings', 'Pengaturan Instans'],
  diagnostics: ['Diagnostics', 'Diagnostik'],
  help: ['Help', 'Bantuan'],
} as const;

test('committed Portal modules persist one visit each, independent of locale, hash and the Activity page', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });

  const visitPath = '/api/v1/activity/visits';
  const visitRequests: unknown[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === visitPath) visitRequests.push(request.postDataJSON());
  });
  const waitForVisit = (module: keyof typeof moduleLabels) => page.waitForResponse((response) =>
    new URL(response.url()).pathname === visitPath && response.request().postDataJSON()?.module === module);

  await page.goto('/login?lang=en');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(visitRequests).toHaveLength(0);
  const dashboardVisit = waitForVisit('dashboard');
  await page.locator('[name=identifier]').fill('activity-browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await dashboardVisit).status()).toBe(204);

  const command = page.getByRole('button', { name: 'Search commands', exact: true });
  const search = async (query: string) => {
    await command.click();
    const dialog = page.getByRole('dialog', { name: 'Search commands' });
    const input = dialog.getByRole('combobox');
    await input.fill(query);
    await input.press('Enter');
  };

  const usersVisit = waitForVisit('users');
  await search('Users');
  expect((await usersVisit).status()).toBe(204);
  await search('Roles');
  await expect(page).toHaveURL(/\/roles\?lang=en$/);
  await expect(page.getByRole('heading', { name: 'Roles', exact: true })).toBeVisible();

  const accountMenu = page.getByRole('button', { name: 'Account menu', exact: true });
  const menu = page.getByRole('group', { name: 'Account menu', exact: true });
  const accountVisit = waitForVisit('account');
  await accountMenu.click();
  await menu.getByRole('link', { name: 'Security', exact: true }).click();
  expect((await accountVisit).status()).toBe(204);
  await accountMenu.click();
  await menu.getByRole('link', { name: 'Profile', exact: true }).click();
  await expect(page.locator('#account-profile')).toBeFocused();

  const settingsVisit = waitForVisit('settings');
  await page.getByRole('link', { name: 'Instance Settings', exact: true }).click();
  expect((await settingsVisit).status()).toBe(204);

  const diagnosticsVisit = waitForVisit('diagnostics');
  await page.getByRole('link', { name: 'Diagnostics', exact: true }).click();
  expect((await diagnosticsVisit).status()).toBe(204);

  const helpVisit = waitForVisit('help');
  await accountMenu.click();
  await menu.getByRole('link', { name: 'Help', exact: true }).click();
  expect((await helpVisit).status()).toBe(204);

  // Change only the query through the router's history listener, without a document reload.
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.set('lang', 'id');
    history.replaceState(history.state, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  });
  await expect(page.getByRole('heading', { name: 'Bantuan', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Dasbor', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=id$/);

  await page.getByRole('link', { name: 'Aktivitas', exact: true }).click();
  await expect(page).toHaveURL(/\/activity\?lang=id$/);
  for (const locale of ['id', 'en'] as const) {
    if (locale === 'en') await page.goto('/activity?lang=en');
    const id = locale === 'id';
    const title = id ? 'Aktivitas' : 'Activity';
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    const table = page.getByRole('table', { name: title, exact: true });
    const visits = table.getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: id ? 'Mengunjungi modul' : 'Visited a module', exact: true }) })
      .filter({ has: page.getByRole('cell', { name: 'Activity Browser Admin', exact: true }) });
    await expect(visits).toHaveCount(6);
    for (const labels of Object.values(moduleLabels)) {
      await expect(visits.filter({ has: page.getByRole('cell', { name: labels[id ? 1 : 0], exact: true }) })).toHaveCount(1);
    }
  }
  expect(visitRequests).toEqual(Object.keys(moduleLabels).map((module) => ({ module })));
});

test('Activity filters request the server and keep names, failures and empty states meaningful', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');

  await page.goto('/login?lang=en');
  const visit = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/activity/visits'
    && response.request().postDataJSON()?.module === 'dashboard');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await visit).status()).toBe(204);

  await page.getByRole('link', { name: 'Activity', exact: true }).click();
  const filters = page.getByRole('group', { name: 'Filter activity' });
  const table = page.getByRole('table', { name: 'Activity' });
  await expect(table.getByRole('cell', { name: 'Browser Fixture Admin', exact: true }).first()).toBeVisible();

  // Exercise the empty view deterministically; the suite fixture may already have legacy actions.
  const actionFilter = /\/api\/v1\/activity\?kind=actions$/;
  await page.route(actionFilter, (route) => route.fulfill({ status: 200, json: { data: [], has_more: false } }), { times: 1 });
  const actions = page.waitForResponse((response) => actionFilter.test(response.url()));
  await filters.getByRole('button', { name: 'Actions', exact: true }).click();
  expect((await actions).status()).toBe(200);
  await expect(table).toBeHidden();
  await expect(page.getByText('No actions recorded yet.', { exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Actions', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Exercise a real action without requiring a storage worker in the browser fixture.
  const writes = await page.evaluate(async () => {
    await fetch('/api/v1/auth/csrf');
    const token = document.cookie.split('; ').find((part) => part.startsWith('XSRF-TOKEN='))?.slice(11);
    if (!token) throw new Error('Missing fixture CSRF token');
    const update = (name: string) => fetch('/api/v1/account/profile', {
      method: 'PATCH',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token) },
      body: JSON.stringify({ name }),
    });
    const changed = await update('Activity Directory Fixture');
    const restored = await update('Browser Fixture Admin');
    return [changed.status, restored.status];
  });
  expect(writes).toEqual([200, 200]);
  await filters.getByRole('button', { name: 'All', exact: true }).click();
  await expect(table.getByRole('rowheader', { name: 'Updated display name', exact: true }).first()).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Visited a module', exact: true }).first()).toBeVisible();
  await filters.getByRole('button', { name: 'Actions', exact: true }).click();
  await expect(table.getByRole('rowheader', { name: 'Updated display name', exact: true }).first()).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Visited a module', exact: true })).toHaveCount(0);

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const visitFilter = /\/api\/v1\/activity\?kind=visits$/;
  let visitFailures = 0;
  await page.route(visitFilter, async (route) => {
    visitFailures++;
    await held;
    await route.fulfill({ status: 503, json: { message: 'Fixture failure' } });
  });
  try {
    await filters.getByRole('button', { name: 'Visits', exact: true }).click();
    await expect(page.getByText('Loading activity…', { exact: true })).toHaveCount(1);
    await expect(table).toBeHidden();
    release();
    await expect(page.getByRole('alert').getByText('Could not load activity.', { exact: true })).toBeVisible();
    expect(visitFailures).toBe(1);
  } finally {
    release();
    await page.unroute(visitFilter);
  }
  const visits = page.waitForResponse((response) => visitFilter.test(response.url()));
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  expect((await visits).status()).toBe(200);
  await expect(table.getByRole('rowheader', { name: 'Visited a module', exact: true }).first()).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Updated display name', exact: true })).toHaveCount(0);

  await page.route(/\/api\/v1\/activity\?kind=all$/, (route) => route.fulfill({ status: 200, json: {
    data: [{ actor_id: fixtureId(412), event: 'module_visited', module: 'users', occurred_at: '2026-12-16T00:10:00Z' }],
    has_more: false,
  } }));
  await page.goto('/activity?lang=id');
  await expect(page.getByRole('group', { name: 'Filter aktivitas' }).getByRole('button', { name: 'Semua', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('cell', { name: 'Akun #412', exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileRow = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Mengunjungi modul' }) });
  await expect(mobileRow).toBeVisible();
  expect(await mobileRow.evaluate((row) => {
    const bounds = row.getBoundingClientRect();
    const cells = Array.from(row.children, (cell) => cell.getBoundingClientRect());
    return cells.length === 4 && bounds.right <= window.innerWidth
      && cells.every((cell) => cell.width > 0 && cell.left >= bounds.left && cell.right <= bounds.right);
  })).toBe(true);
});
