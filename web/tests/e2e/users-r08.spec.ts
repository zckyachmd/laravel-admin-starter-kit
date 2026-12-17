import { expect, test, type Page } from '../cross-app-test';

const member = {
  id: 78, name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, platform_role: null, is_disabled: false, status_revision: 3,
  teams: [{ id: 14, name: 'Design' }, { id: 21, name: 'Support' }],
  security: { email_verified: true, passkey_configured: false, totp_configured: true },
};
const admin = { id: 26, name: 'Fixture Admin', email: 'fixture@example.test', is_admin: true, platform_role: 'super-admin', is_disabled: false };

async function signIn(page: Page) {
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.CROSS_APP_FIXTURE_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function mockDirectory(page: Page, canChange = true) {
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [member, admin],
    meta: { current_page: 1, last_page: 1, total: 2, per_page: 25, can_change_status: canChange, can_export: true,
      custom_role_assignment_available: false, stats: { total: 2, active: 2, disabled: 0, requires_setup: 0 },
      teams: member.teams },
  } }));
}

test('desktop uses one menu for ellipsis, context and keyboard; filters and both exports are consistent', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockDirectory(page);
  await page.route('**/api/v1/users/78', (route) => route.fulfill({ json: { data: member } }));
  await signIn(page);
  await page.goto('/users?lang=en');
  await expect(page.getByRole('columnheader')).toHaveCount(6);
  const action = page.getByRole('button', { name: 'Actions for Nara Lestari' });
  const menu = page.getByRole('menu', { name: 'Actions for Nara Lestari' });
  await action.click();
  await expect(menu.getByRole('menuitem', { name: 'View details' })).toBeFocused();
  await menu.getByRole('menuitem', { name: 'View details' }).press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Account history' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(action).toBeFocused();
  const rowHeader = page.getByRole('rowheader', { name: /Nara Lestari/ });
  const rowBounds = (await rowHeader.boundingBox())!;
  await rowHeader.click({ button: 'right', position: { x: 15, y: 12 } });
  await expect(menu).toBeVisible();
  expect(Math.abs((await menu.boundingBox())!.x - (rowBounds.x + 15))).toBeLessThan(2);
  await expect(menu.getByRole('group', { name: 'Access management' })).toBeVisible();
  await expect(menu.getByRole('group', { name: 'Account assistance' })).toBeVisible();
  await expect(menu.getByRole('separator')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(action).toBeFocused();
  await action.press('Shift+F10');
  await menu.getByRole('menuitem', { name: 'View details' }).click();
  await expect(page).toHaveURL(/\/users\/78/);
  await expect(page.getByRole('heading', { name: member.name })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('dialog').getByText('Design', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close user details' }).click();
  await expect(page).toHaveURL(/\/users\?lang=en$/);
  const adminAction = page.getByRole('button', { name: 'Actions for Fixture Admin' });
  await adminAction.click();
  await expect(page.getByRole('menuitem', { name: 'Deactivate' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  const sort = page.getByRole('button', { name: 'Name', exact: true });
  await sort.hover();
  expect(await sort.evaluate((button) => parseFloat(getComputedStyle(button).borderTopLeftRadius))).toBeGreaterThan(0);
  await sort.click();
  await expect(page).toHaveURL(/sort=name_desc/);
  await expect(page.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'descending');
  await page.getByRole('button', { name: /^Filter/ }).click();
  const filter = page.getByRole('region', { name: 'Directory filters' });
  await filter.getByLabel('Teams', { exact: true }).click();
  await page.getByRole('option', { name: 'Design' }).click();
  await expect(page).toHaveURL(/team_id=14/);
  await expect(filter.getByRole('button', { name: 'Teams' })).toBeFocused();
  await expect(page.getByRole('button', { name: /^Filter/ })).toHaveAccessibleName('Filter 1');
  for (const format of ['csv', 'xlsx'] as const) {
    await page.route('**/api/v1/users/exports', (route) => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers()['x-expected-account']).toMatch(/^\d+$/);
      expect(route.request().postDataJSON()).toEqual({ team_id: 14, sort: 'name_desc', format, locale: 'en' });
      return route.fulfill({ status: 202, json: { data: { id: 'fixture-export-' + format, status: 'queued' } } });
    }, { times: 1 });
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const exportMenu = page.getByRole('menu', { name: 'Export' });
    await expect(exportMenu).toContainText('2 matching accounts');
    await expect(exportMenu.getByText('2 matching accounts')).toHaveCSS('text-align', 'center');
    const queued = page.waitForResponse('**/api/v1/users/exports');
    await page.getByRole('menuitem', { name: 'Export ' + format.toUpperCase() }).click();
    expect((await queued).status()).toBe(202);
    await expect(page.getByText('Export queued', { exact: true }).last()).toBeVisible();
  }
  const capture = process.env.USERS_R08_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: capture + '/users-desktop.png', animations: 'disabled' });
});

test('mobile unfolds compact rows, protects unknown security and preserves a failed status draft', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await mockDirectory(page);
  await signIn(page);
  await page.goto('/users?lang=en');
  const filterTrigger = page.getByRole('button', { name: /^Filter/ });
  await filterTrigger.click();
  const filterRegion = page.getByRole('region', { name: 'Directory filters' });
  await expect(filterRegion).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await filterTrigger.click();
  await expect(filterRegion).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show details · Nara Lestari' })).toBeVisible();
  await page.getByRole('button', { name: 'Show details · Nara Lestari' }).press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'View details' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Actions for Nara Lestari' })).toBeFocused();
  const actionBounds = await page.getByRole('button', { name: 'Actions for Nara Lestari' }).boundingBox();
  expect(actionBounds!.x + actionBounds!.width).toBeLessThanOrEqual(320);
  const nameBounds = await page.getByText('Nara Lestari', { exact: true }).boundingBox();
  expect(nameBounds!.width).toBeGreaterThan(90);
  await page.getByRole('button', { name: 'Show details · Nara Lestari' }).click();
  await expect(page.getByRole('button', { name: 'Hide details · Nara Lestari' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Design, Support')).toBeVisible();
  await expect(page.getByText('Email verified', { exact: true })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const capture = process.env.USERS_R08_CAPTURE_DIR;
  if (capture) await page.screenshot({ path: capture + '/users-mobile.png', animations: 'disabled' });

  let writes = 0;
  await page.route('**/api/v1/users/78/status', (route) => {
    writes++;
    expect(route.request().headers()['x-expected-account']).toMatch(/^\d+$/);
    expect(route.request().postDataJSON()).toEqual({ is_disabled: true, reason: 'security', reason_detail: 'Synthetic reason only', status_revision: 3 });
    return writes === 1 ? route.fulfill({ status: 422, json: { errors: { 'status.reason_detail': ['Do not show raw API text'] } } })
      : route.fulfill({ status: 409, json: { message: 'Synthetic conflict' } });
  });
  await page.getByRole('button', { name: 'Actions for Nara Lestari' }).click();
  await page.getByRole('menuitem', { name: 'Deactivate' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await modal.getByRole('button', { name: 'Deactivate' }).click();
  await expect(modal.getByText('Enter a reason to continue.')).toBeVisible();
  expect(writes).toBe(0);
  await modal.getByLabel('Reason category').click();
  await page.getByRole('option', { name: 'Account security' }).click();
  await modal.getByRole('textbox', { name: 'Reason', exact: true }).fill('Synthetic reason only');
  await modal.getByRole('button', { name: 'Deactivate' }).click();
  await expect(modal.getByRole('textbox', { name: 'Reason', exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(modal.getByText('Do not show raw API text')).toHaveCount(0);
  await modal.getByRole('button', { name: 'Deactivate' }).click();
  await expect(modal.getByText('The account changed.', { exact: false })).toBeVisible();
  await expect(modal.getByRole('textbox', { name: 'Reason', exact: true })).toHaveValue('Synthetic reason only');
  await expect(modal.getByRole('button', { name: 'Deactivate' })).toBeDisabled();
  expect(writes).toBe(2);
  if (capture) await page.screenshot({ path: capture + '/users-mobile-conflict.png', animations: 'disabled' });
  const read = page.waitForResponse(/\/api\/v1\/users(?:\?.*)?$/);
  await modal.getByRole('button', { name: 'Refresh directory', exact: true }).click();
  await read;
  await expect(modal).toHaveCount(0);
  expect(writes).toBe(2);
});

for (const width of [320, 390]) {
  test(`shows scoped event details with changes collapsed on every open at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 480 });
    await mockDirectory(page, false);
    await page.route('**/api/v1/users/78', (route) => route.fulfill({ json: { data: member } }));
    await signIn(page);
    let reads = 0;
    await page.route('**/api/v1/users/78/history', (route) => {
      reads++;
      return route.fulfill({ json: {
        data: [
          { id: 1, actor_name: 'Fixture Reviewer', occurred_at: '2026-12-16T10:00:00Z', event: 'status_changed', context: 'directory',
            reason: 'security', reason_detail: 'Synthetic audit observation. '.repeat(12),
            changes: [{ field: 'is_disabled', before: false, after: true }] },
          { id: 2, actor_name: null, occurred_at: '2026-12-15T10:00:00Z', event: 'sessions_ended', context: 'security', sessions_ended: 2 },
          { id: 3, actor_name: null, occurred_at: '2026-12-14T10:00:00Z', event: 'verification_requested', context: 'security' },
        ],
        meta: { next_cursor: null },
      } });
    });
    await page.goto('/users?lang=en');
    await expect(page.getByRole('button', { name: 'Actions for Nara Lestari' })).toBeVisible();
    expect(reads).toBe(0);
    await page.goto('/users/78?tab=history&lang=en');
    const recorded = page.getByRole('button', { name: /User Directory.*Account disabled/ });
    await expect(recorded).toBeVisible();
    await expect(page.getByText(/Synthetic audit observation/)).toHaveCount(0);
    await recorded.click();
    const detail = page.getByRole('dialog', { name: 'Account disabled' });
    const capture = process.env.USERS_R08_CAPTURE_DIR;
    const changes = detail.locator('details');
    await expect(detail.getByText(/Synthetic audit observation/)).toBeVisible();
    await expect(changes).not.toHaveAttribute('open', '');
    await expect(detail.getByText('Before', { exact: true })).toBeHidden();
    expect(await detail.locator('dt').allTextContents()).toEqual(['When', 'By', 'Affected account', 'Email', 'Before', 'After']);
    await expect(detail.getByRole('button', { name: 'Close', exact: true })).toBeInViewport();
    expect(await detail.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width);
    if (capture) await page.screenshot({ path: capture + '/users-history-detail-' + width + '.png', animations: 'disabled' });
    await changes.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(changes).toHaveAttribute('open', '');
    await expect(detail.getByText('Before', { exact: true })).toBeVisible();
    await expect(detail.getByText('Disabled', { exact: true })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Close', exact: true })).toBeInViewport();
    await detail.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(detail).toHaveCount(0);
    await expect(recorded).toBeFocused();
    await recorded.click();
    await expect(changes).not.toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(detail).toHaveCount(0);
    await page.getByRole('button', { name: /Security.*All sessions ended/ }).click();
    const sessionDetail = page.getByRole('dialog', { name: 'All sessions ended' });
    await expect(sessionDetail.getByText('2 active sessions were signed out.')).toBeVisible();
    await expect(sessionDetail.locator('details')).toHaveCount(0);
    await sessionDetail.getByRole('button', { name: 'Close event details' }).click();
    await expect(page.getByRole('dialog', { name: 'User details' })).toBeVisible();
    expect(reads).toBe(1);
    if (capture) await page.screenshot({ path: capture + '/users-history-' + width + '.png', animations: 'disabled' });
  });
}

test('short history does not show an end marker without actual scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 630 });
  await mockDirectory(page, false);
  await page.route('**/api/v1/users/78', (route) => route.fulfill({ json: { data: member } }));
  await page.route('**/api/v1/users/78/history', (route) => route.fulfill({ json: {
    data: [{ id: 1, actor_name: null, occurred_at: '2026-12-16T10:00:00Z', event: 'verification_requested', context: 'security' }],
    meta: { next_cursor: null },
  } }));
  await signIn(page);
  await page.goto('/users/78?tab=history&lang=en');
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await expect(drawer.getByRole('button', { name: /Email verification requested/ })).toBeVisible();
  const body = drawer.locator('[data-dialog-scroll-body]').first();
  await body.hover({ position: { x: 65, y: 110 } });
  await page.mouse.wheel(0, 700);
  expect(await body.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(drawer.getByText('End of history')).toHaveCount(0);
});

test('appends history only after drawer scrolling; transient retries retain entries', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 630 });
  await mockDirectory(page, false);
  await page.route('**/api/v1/users/78', (route) => route.fulfill({ json: { data: member } }));
  await signIn(page);
  const pages: string[] = [];
  const fixtureEntry = (id: number) => ({ id, actor_name: 'Fixture reviewer ' + id, event: 'status_changed', context: 'directory', changes: [{ field: 'is_disabled', before: false, after: true }],
    occurred_at: '2026-12-16T10:00:00Z', reason: 'security', reason_detail: 'Fixture reason ' + id });
  await page.route(/\/api\/v1\/users\/78\/history(?:\?.*)?$/, (route) => {
    const number = new URL(route.request().url()).searchParams.get('cursor') ?? '1';
    pages.push(number);
    if (number === '3' && pages.filter((number) => number === '3').length === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: {
      data: number === '1' ? Array.from({ length: 18 }, (_, index) => fixtureEntry(index + 1))
        : number === '2' ? Array.from({ length: 12 }, (_, index) => fixtureEntry(index + 18)) : [fixtureEntry(30)],
      meta: { next_cursor: number === '1' ? '2' : number === '2' ? '3' : null },
    } });
  });
  await page.goto('/users/78?tab=history&lang=en');
  const drawer = page.getByRole('dialog', { name: 'User details' });
  const scroller = drawer.locator('[data-dialog-scroll-body]').first();
  const rows = drawer.locator('.status-history-item');
  await expect(rows).toHaveCount(18);
  const end = drawer.getByText('End of history');
  await expect(end).toHaveCount(0);
  expect(pages).toEqual(['1']);
  expect(await scroller.evaluate((body) => body.scrollTop)).toBe(0);
  await scroller.hover({ position: { x: 100, y: 130 } });
  await page.mouse.wheel(0, 3000);
  await expect(rows).toHaveCount(29);
  expect(pages).toEqual(['1', '2']);
  const detail = page.getByRole('dialog', { name: 'Account disabled' });
  const row = rows.nth(17);
  await row.scrollIntoViewIfNeeded();
  const beforeDetail = await scroller.evaluate((body) => body.scrollTop);
  expect(beforeDetail).toBeGreaterThan(0);
  await row.click();
  await expect(detail.getByText('Fixture reason 18')).toBeVisible();
  expect(await detail.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(await scroller.evaluate((body) => body.scrollTop)).toBe(beforeDetail);
  expect(pages).toEqual(['1', '2']);
  await scroller.hover({ position: { x: 100, y: 130 } });
  await page.mouse.wheel(0, 3000);
  const failed = drawer.getByText('We couldn’t load history.');
  await expect(failed).toBeVisible();
  await expect(rows).toHaveCount(29);
  expect(pages).toEqual(['1', '2', '3']);
  await page.mouse.wheel(0, 3000);
  await expect(failed).toBeVisible();
  expect(pages).toEqual(['1', '2', '3']);
  await drawer.getByRole('button', { name: 'Try again' }).click();
  await expect(rows).toHaveCount(30);
  await expect(end).toHaveCount(0);
  // Ignore non-input scrolling, such as focus restoration and layout changes.
  await scroller.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(end).toHaveCount(0);
  await scroller.evaluate((node) => { node.scrollTop = 0; });
  await scroller.hover({ position: { x: 100, y: 130 } });
  await page.mouse.wheel(0, 3000);
  await expect(end).toBeInViewport();
  await expect(drawer.locator('ol > li.status-history-end')).toHaveText('End of history');
  expect(pages).toEqual(['1', '2', '3', '3']);
});

test('duplicate queued responses stay quiet and export notifications use standard rows', async ({ page }) => {
  await mockDirectory(page);
  await signIn(page);
  const now = Date.now();
  const entry = { created_at: new Date(now).toISOString(), read_at: new Date(now).toISOString() };
  await page.route(/\/api\/v1\/notifications(?:\?.*)?$/, (route) => route.fulfill({ json: { data: [
    { ...entry, id: 'ready', type: 'user_directory_export_ready', expires_at: new Date(now + 600_000).toISOString() },
    { ...entry, id: 'failed', type: 'user_directory_export_failed', failure: 'failed' },
    { ...entry, id: 'expired', type: 'user_directory_export_ready', expires_at: new Date(now - 60_000).toISOString() },
  ], meta: { unread_count: 0, next_cursor: null } } }));
  let posts = 0;
  await page.route('**/api/v1/users/exports', (route) => {
    posts++;
    return route.fulfill({ status: 202, json: { data: { id: 'same-queued-export', status: 'queued' } } });
  });
  let downloads = 0;
  await page.route('**/api/v1/users/exports/*/download', (route) => {
    downloads++;
    expect(route.request().url()).toContain('/ready/download');
    return route.fulfill({ contentType: 'text/csv', headers: { 'Content-Disposition': 'attachment; filename="users.csv"' }, body: 'Name\nSynthetic\n' });
  });
  await page.goto('/users?lang=en');
  const menu = page.getByRole('button', { name: 'Export', exact: true });
  const queuedToast = page.getByText('Export queued', { exact: true });
  async function requestExport() {
    await menu.click();
    const responded = page.waitForResponse('**/api/v1/users/exports');
    await page.getByRole('menuitem', { name: 'Export CSV' }).click();
    expect((await responded).status()).toBe(202);
    await expect(menu).toHaveAttribute('aria-busy', 'false');
  }
  await requestExport();
  await expect(queuedToast).toBeVisible();
  await queuedToast.hover();
  await page.getByRole('button', { name: 'Dismiss message' }).click();
  await expect(queuedToast).toHaveCount(0);
  // A retry after navigation still returns the same id; that is not a new announcement.
  await page.getByRole('link', { name: 'Dashboard', exact: true }).first().click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole('link', { name: 'Users', exact: true }).first().click();
  await expect(page).toHaveURL(/\/users/);
  await requestExport();
  expect(posts).toBe(2);
  await expect(queuedToast).toHaveCount(0);

  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  for (const name of [/Could not prepare the user export/, /User export expired/]) {
    await page.getByRole('link', { name: 'Dashboard', exact: true }).first().click();
    await bell.click();
    const row = page.getByRole('link', { name });
    await expect(row).toBeVisible();
    await expect(row.getByRole('button')).toHaveCount(0);
    await row.click();
    await expect(page).toHaveURL(/\/users/);
    expect(posts).toBe(2);
    expect(downloads).toBe(0);
  }
  await bell.click();
  const ready = page.getByRole('button', { name: /User export ready/ });
  const downloaded = page.waitForEvent('download');
  await ready.click();
  expect((await downloaded).suggestedFilename()).toBe('users.csv');
  expect(downloads).toBe(1);
});

test('a delayed first-row capability cannot move focus or add actions to a different open row', async ({ page }) => {
  await mockDirectory(page);
  let release = () => {};
  const delay = new Promise<void>((resolve) => { release = resolve; });
  let resolveAttempt = () => {};
  const responseAttempted = new Promise<void>((resolve) => { resolveAttempt = resolve; });
  await page.route('**/api/v1/users/78', async (route) => {
    await delay;
    try {
      await route.fulfill({ json: { data: { ...member, session_control: { can_end_all: true, requires_totp: false, active_sessions: 2 } } } });
    } catch {
      // The previous row's request is expected to be canceled when its menu closes.
    } finally {
      resolveAttempt();
    }
  });
  await signIn(page);
  await page.goto('/users?lang=en');
  const first = page.getByRole('button', { name: 'Actions for Nara Lestari' });
  const second = page.getByRole('button', { name: 'Actions for Fixture Admin' });
  const detailRequest = page.waitForRequest('**/api/v1/users/78');
  await first.press('Enter');
  await detailRequest;
  await expect(page.getByRole('menuitem', { name: 'View details' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(first).toBeFocused();
  await second.press('Enter');
  const menu = page.getByRole('menu', { name: 'Actions for Fixture Admin' });
  await menu.getByRole('menuitem', { name: 'View details' }).press('ArrowDown');
  release();
  await responseAttempted;
  await expect(menu.getByRole('menuitem', { name: 'Account history' })).toBeFocused();
  await expect(menu.getByRole('menuitem', { name: /End .*sessions/ })).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(menu).toHaveCount(0);
  await expect(second).toBeFocused();
});

for (const width of [320, 390]) {
  test.describe('touch row actions at ' + width + 'px', () => {
    test.use({ viewport: { width, height: 660 }, hasTouch: true, isMobile: true });
    test('kebab stays within viewport and opens an explicit confirmation', async ({ page }) => {
      await mockDirectory(page);
      await signIn(page);
      await page.goto('/users?lang=en');
      const trigger = page.getByRole('button', { name: 'Actions for Nara Lestari' });
      await trigger.tap();
      const menu = page.getByRole('menu', { name: 'Actions for Nara Lestari' });
      await expect(menu).toBeVisible();
      await expect(menu.getByRole('group', { name: 'Access management' })).toBeVisible();
      await expect(menu.getByRole('group', { name: 'Account assistance' })).toBeVisible();
      await expect(menu.getByRole('separator')).toHaveCount(3);
      const { x, width: menuWidth } = (await menu.boundingBox())!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + menuWidth).toBeLessThanOrEqual(width);
      await expect(menu).toHaveCSS('overscroll-behavior-y', 'auto');
      await expect(menu.getByRole('menuitem', { name: 'Deactivate' })).toHaveCSS('min-block-size', '44px');
      await menu.getByRole('menuitem', { name: 'Deactivate' }).tap();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(menu).toHaveCount(0);
    });
  });
}
