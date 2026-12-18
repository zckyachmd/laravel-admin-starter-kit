import { expect, test } from '../cross-app-test';
import { fixtureId } from '../support/fixture-id';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
const account = fixtureId(9);
const active = { id: fixtureId(2), name: 'Customer Support', description: 'Coordinates support requests.', owner: { id: fixtureId(17), name: 'Bima Nugraha' }, status: 'active', member_count: 24 };
const archived = { id: fixtureId(3), name: 'Recruitment 2025', description: null, owner: null, status: 'archived', member_count: 2 };
const summary = { active: 1, archived: 1 };
const navigation = { users: true, activity: true, audit_trail: true };

test('Teams Index uses the header slot, persists Owner/Members sorting, and opens the existing team workspace', async ({ page }, info) => {
  const requests: URLSearchParams[] = [];
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  let selection = 0;
  let created: unknown;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: account, name: 'Admin', email: 'admin@example.test', can_use_instance: true, active_team_id: null,
      navigation, teams: [{ id: active.id, name: active.name }] },
    meta: { account_preferences: { locale: 'en', theme: 'dark' } },
  } }));
  await page.route('**/api/v1/auth/csrf', (route) => route.fulfill({ status: 204, headers: { 'set-cookie': 'XSRF-TOKEN=fixture; Path=/' } }));
  await page.route(/\/api\/v1\/teams(?:\?.*)?$/, (route) => {
    if (route.request().method() === 'POST') {
      created = route.request().postDataJSON();
      expect(route.request().headers()['x-expected-account']).toBe(account);
      return route.fulfill({ status: 201, json: { data: { ...active, id: fixtureId(10), name: 'Quality Assurance' } } });
    }
    const query = new URL(route.request().url()).searchParams;
    requests.push(query);
    const data = query.get('status') === 'archived' ? [archived] : query.get('q') === 'nomatch' ? [] : [active, archived];
    return route.fulfill({ json: { data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length, can_create: true, summary } } });
  });
  await page.route('**/api/v1/auth/team', (route) => {
    selection++;
    return route.abort();
  });
  await page.route(`**/api/v1/teams/${active.id}/workspace-navigation`, (route) => route.fulfill({ json: {
    data: { invitations: true, access_requests: true, activity: true, audit_trail: true },
  } }));
  await page.route(`**/api/v1/teams/${active.id}/users*`, (route) => route.fulfill({ json: { data: [], meta: { last_page: 1 } } }));
  await page.goto(prefix + '/teams?lang=en&q=Customer');
  const create = page.locator('[data-slot="page-heading-actions"]').getByRole('button', { name: 'Create team' });
  await expect(create).toBeVisible();
  const archivedInfo = page.getByRole('button', { name: 'About Archived' });
  await archivedInfo.hover();
  await expect(page.getByRole('tooltip')).toContainText('Archived teams remain');
  await page.keyboard.press('Escape');
  expect(await create.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return !!hit && el.contains(hit);
  })).toBe(true);
  const table = page.getByRole('table', { name: 'Teams' });
  const owner = table.locator('th[data-column=owner]');
  const memberCount = table.locator('th[data-column=members]');
  await owner.getByRole('button').press('Enter');
  await expect(owner).toHaveAttribute('aria-sort', 'ascending');
  await expect.poll(() => requests.at(-1)?.get('sort')).toBe('owner_asc');
  await expect(page).toHaveURL((url) => url.searchParams.get('sort') === 'owner_asc' && url.searchParams.get('q') === 'Customer');
  await memberCount.getByRole('button').click();
  await expect(memberCount).toHaveAttribute('aria-sort', 'descending');
  await expect.poll(() => requests.at(-1)?.get('sort')).toBe('members_desc');
  const status = table.locator('th[data-column=status]');
  await status.getByRole('button').click();
  await expect(status).toHaveAttribute('aria-sort', 'ascending');
  await expect.poll(() => requests.at(-1)?.get('sort')).toBe('status_asc');
  await status.getByRole('button').press('Enter');
  await expect(status).toHaveAttribute('aria-sort', 'descending');
  await expect.poll(() => requests.at(-1)?.get('sort')).toBe('status_desc');
  await page.getByRole('button', { name: 'Status', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Archived', exact: true }).click();
  await expect(table.getByText('Recruitment 2025')).toBeVisible();
  await expect(table.getByRole('link', { name: /Recruitment/ })).toHaveCount(0);
  await expect.poll(() => requests.at(-1)?.get('status')).toBe('archived');
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create team' });
  await dialog.getByLabel('Team name').fill('Quality Assurance');
  await dialog.getByLabel('Description (optional)').fill('Release checks.');
  await dialog.getByRole('button', { name: 'Create team' }).click();
  await expect(dialog).not.toBeVisible();
  await expect.poll(() => created).toEqual({ name: 'Quality Assurance', description: 'Release checks.' });
  const row = table.getByRole('row').filter({ hasText: active.name });
  await expect(row).toBeVisible();
  await row.getByRole('cell', { name: '24', exact: true }).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: `Actions for ${active.name}` });
  await expect(menu.getByRole('menuitem', { name: 'Activity' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Open team' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Access requests' })).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText(['Members', 'Invitations', 'Access requests', 'Activity', 'Audit trail', 'Team summary', 'Copy team link']);
  await expect(menu.getByRole('separator')).toHaveCount(1);
  await expect(menu.locator('[role="separator"] + [role="menuitem"]')).toHaveText('Team summary');
  await expect(menu.locator('.users-row-options-title')).toHaveText(active.name);
  const desktopMenu = await menu.boundingBox();
  const desktopItem = await menu.getByRole('menuitem').first().boundingBox();
  expect(desktopMenu && desktopMenu.width <= 196 && desktopItem && desktopItem.height >= 36).toBe(true);
  await page.screenshot({ path: info.outputPath('teams-index-dark-shortcuts-1440.png'), animations: 'disabled' });
  await menu.getByRole('menuitem', { name: 'Copy team link' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp('/teams/' + active.id));
  await expect(page.getByText('Team link copied.', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: `Actions for ${active.name}` }).click();
  await page.keyboard.press('Escape');
  const action = row.getByRole('button', { name: `Actions for ${active.name}` });
  await expect(action).toBeFocused();
  await page.mouse.move(110, 30);
  expect(await action.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  expect(await row.getByRole('rowheader').evaluate((el) => getComputedStyle(el, '::before').boxShadow)).toBe('none');
  await page.screenshot({ path: info.outputPath('teams-index-desktop.png'), animations: 'disabled' });
  await row.getByRole('cell', { name: '24', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === prefix + '/teams/' + active.id);
  await expect(page.getByRole('heading', { name: 'Customer Support', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Members', level: 2, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Customer Support', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Members', level: 2, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch team: Application' })).toBeVisible();
  expect(selection).toBe(0);
});

for (const width of [320, 390]) {
test('Teams Index fits at ' + width + 'px and never renders Create without server capability', async ({ page }, info) => {
  await page.setViewportSize({ width, height: 844 });
  const observerTeam = { ...active, name: 'Customer Support and Service Operations Directory' };
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: account, name: 'Observer', email: 'observer@example.test', can_use_instance: true, active_team_id: null,
      teams: [{ id: active.id, name: observerTeam.name, read_only: true }], navigation },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/teams(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [observerTeam, archived], meta: { current_page: 1, last_page: 1, per_page: 25, total: 2, can_create: false, summary },
  } }));
  const writes: string[] = [];
  const archivedScopeReads: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'PUT' && path === '/api/v1/auth/team') writes.push(path);
    if (path.includes('/teams/' + archived.id + '/')) archivedScopeReads.push(path);
  });
  await page.goto(prefix + '/teams?lang=en');
  await expect(page.getByRole('link', { name: /Customer Support/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create team' })).toHaveCount(0);
  await page.getByRole('button', { name: `Actions for ${observerTeam.name}` }).click();
  await expect(page.getByRole('menuitem', { name: 'Copy team link' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Activity' })).toHaveCount(0);
  const observerMenu = page.getByRole('menu', { name: `Actions for ${observerTeam.name}` });
  await expect(observerMenu.getByRole('menuitem')).toHaveText(['Team summary', 'Copy team link']);
  await expect(observerMenu.getByRole('separator')).toHaveCount(0);
  const visibleTitle = observerMenu.locator('.users-row-options-title');
  await expect(visibleTitle).toHaveAttribute('title', observerTeam.name);
  expect(await visibleTitle.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const touchItem = await observerMenu.getByRole('menuitem').first().boundingBox();
  expect(touchItem && touchItem.height >= 44).toBe(true);
  await page.screenshot({ path: info.outputPath('teams-index-observer-menu-' + width + '.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sort', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sort by Owner, ascending' }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get('sort') === 'owner_asc');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  const headingStart = await page.locator('th[data-column=status] button > span').boundingBox();
  const valueStart = await page.locator('td[data-column=status] [data-slot=badge]').first().boundingBox();
  expect(headingStart && valueStart && Math.abs(headingStart.x - valueStart.x) < 2).toBe(true);
  const identity = page.locator('.teams-index-team-title strong').first();
  expect(await identity.evaluate((name) => {
    const description = name.closest('.users-identity-label')?.querySelector('.teams-index-team-description');
    return getComputedStyle(name).whiteSpace === 'nowrap'
      && name.scrollWidth > name.clientWidth
      && Boolean(description && description.getBoundingClientRect().top >= name.getBoundingClientRect().bottom);
  })).toBe(true);
  await page.screenshot({ path: info.outputPath('teams-index-mobile.png'), animations: 'disabled' });
  const archivedRow = page.getByRole('row').filter({ hasText: archived.name });
  const archivedActions = archivedRow.getByRole('button', { name: `Actions for ${archived.name}` });
  await archivedActions.click();
  const menu = page.getByRole('menu', { name: `Actions for ${archived.name}` });
  await expect(menu.getByRole('menuitem')).toHaveCount(1);
  await menu.getByRole('menuitem', { name: 'Team summary' }).click();
  const summaryDialog = page.getByRole('dialog', { name: `Team summary · ${archived.name}` });
  await expect(summaryDialog.getByText('Archived', { exact: true })).toBeVisible();
  await expect(summaryDialog.getByText('2', { exact: true })).toBeVisible();
  await expect(summaryDialog.getByText('Owner', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('teams-index-archived-summary.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(archivedActions).toBeFocused();
  await archivedRow.getByRole('rowheader').click({ button: 'right' });
  await expect(menu.getByRole('menuitem', { name: 'Team summary' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL((url) => url.pathname === prefix + '/teams');
  expect(writes).toEqual([]);
  expect(archivedScopeReads).toEqual([]);
});
}

test('Teams Index retains shared geometry and offers recovery in empty and failed states', async ({ page }, info) => {
  let failed = false;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: account, name: 'Admin', email: 'admin@example.test', can_use_instance: true, active_team_id: null, navigation, teams: [] },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/teams(?:\?.*)?$/, (route) => {
    if (failed) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0, can_create: true, summary: { active: 0, archived: 0 } } } });
  });
  await page.setViewportSize({ width: 768, height: 860 });
  await page.goto(prefix + '/teams?lang=en');
  await expect(page.getByRole('heading', { name: 'No teams yet' })).toBeVisible();
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    const create = page.getByRole('button', { name: 'Create team' });
    const status = page.getByRole('button', { name: 'Status', exact: true });
    await expect(create).toBeVisible();
    expect(await create.evaluate((button) => Math.round(button.getBoundingClientRect().height))).toBe(44);
    expect(await status.evaluate((button) => Math.round(button.getBoundingClientRect().height))).toBe(44);
    expect(await create.evaluate((button) => button.getBoundingClientRect().width)).toBeLessThan(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByLabel('Search team or owner', { exact: true }).fill('Missing team');
  await expect(page.getByRole('heading', { name: 'No teams found' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('teams-index-empty-320.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Show all teams' }).click();
  await expect(page.getByRole('heading', { name: 'No teams yet' })).toBeVisible();
  failed = true;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Could not load teams');
  failed = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'No teams yet' })).toBeVisible();
});
