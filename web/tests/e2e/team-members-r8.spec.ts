import { expect, test } from '../cross-app-test';
import { fixtureId } from '../support/fixture-id';

const team = fixtureId(20);
const actor = fixtureId(7);
const invitee = { id: fixtureId(88), name: 'Eligible Fixture', email_hint: 'e•••@example.test' };
const offline = { id: fixtureId(31), name: 'Roster Fixture Offline', email: 'offline@example.test', presence: { state: 'offline', expires_at: '2099-01-01T00:00:00Z' }, last_seen_at: '2026-01-02T01:00:00Z' };
const owner = { id: actor, name: 'Ownership Fixture' };
const password = 'synthetic-test-proof';

test('Members uses exact Users avatar tooltips, scoped picker, and standard 320px proof dialogs', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const writes: Array<{ path: string; body: unknown }> = [];
  const candidateSearches: string[] = [];
  let asRecipient = false;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { ...(asRecipient ? { id: offline.id, name: offline.name } : owner), email: 'owner@example.test', can_use_instance: !asRecipient, active_team_id: asRecipient ? team : null,
      navigation: { users: true }, teams: [{ id: team, name: 'Demo Roster' }] },
    meta: { account_preferences: { locale: 'en', theme: 'dark', timezone: 'Asia/Jakarta' } },
  } }));
  await page.route('**/api/v1/auth/team', async (route) => {
    writes.push({ path: 'workspace-switch', body: route.request().postDataJSON() });
    await route.abort();
  });
  await page.route('**/api/v1/users/presence*', async (route) => {
    writes.push({ path: 'unscoped presence', body: null });
    await route.abort();
  });
  await page.route('**/api/v1/auth/csrf', (route) => route.fulfill({ status: 204,
    headers: { 'set-cookie': 'XSRF-TOKEN=fixture; Path=/' },
  }));
  const roster = new RegExp('/api/v1/teams/' + team + '/users(?:\\?.*)?$');
  await page.route(roster, (route) => {
    const search = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: {
      data: search.get('q') ? [offline] : [offline, { ...owner, email: 'owner@example.test', is_owner: true, is_team_admin: true }],
      meta: { current_page: 1, last_page: 1, total: 2, per_page: 25, can_manage_access: false },
    } });
  });
  await page.route(`**/api/v1/teams/${team}/users/admission`, (route) => route.fulfill({ json: {
    data: { can_invite: false, can_add_directly: true, can_search_candidates: true, requires_totp: false },
  } }));
  await page.route(`**/api/v1/teams/${team}/users/admission-candidates?*`, (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') ?? '';
    candidateSearches.push(query);
    expect(route.request().headers()['x-expected-account']).toBe(actor);
    return route.fulfill({ json: { data: [invitee] } });
  });
  await page.route(`**/api/v1/teams/${team}/users/admissions`, (route) => {
    writes.push({ path: 'admission', body: route.request().postDataJSON() });
    return route.fulfill({ status: 204 });
  });
  const pending = { id: fixtureId(91), recipient: { id: offline.id, name: offline.name }, expires_at: '2099-01-01T00:00:00Z', can_accept: false };
  await page.route(`**/api/v1/teams/${team}/ownership-transfer`, (route) => {
    if (route.request().method() === 'POST') {
      writes.push({ path: 'ownership', body: route.request().postDataJSON() });
      return route.fulfill({ status: 201, json: { data: { owner, can_start: false, requires_totp: false, pending } } });
    }
    return route.fulfill({ json: { data: { owner, can_start: !asRecipient, requires_totp: false, pending: asRecipient ? { ...pending, can_accept: true } : null } } });
  });

  await page.route(`**/api/v1/teams/${team}/ownership-transfer/${pending.id}/accept`, (route) => {
    writes.push({ path: 'accept', body: route.request().postDataJSON() });
    return route.fulfill({ status: 204 });
  });
  await page.goto(`/teams/${team}?lang=en`);
  await expect(page.getByRole('heading', { name: 'Demo Roster', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Members', level: 2, exact: true })).toBeVisible();
  const ownerRow = page.getByRole('row').filter({ hasText: owner.name });
  await expect(ownerRow.getByText('Owner', { exact: true })).toBeVisible();
  await expect(ownerRow.getByText('Team admin', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: offline.name }).getByText('Team admin', { exact: true })).toHaveCount(0);
  const avatar = page.getByRole('button', { name: /^Offline\. Last seen/ });
  await expect(avatar).toBeVisible();
  expect(await avatar.evaluate((dot) => dot.getBoundingClientRect().width < (dot.parentElement?.getBoundingClientRect().width ?? 0))).toBe(true);
  await avatar.focus();
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('Offline');
  await expect(avatar).toHaveAttribute('aria-description', /Jan 2, 2026.*(?:GMT\+7|WIB)/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Presence unavailable' })).toBeVisible();
  await expect(page.getByText('End of member list')).toHaveCount(0);
  await expect(page.locator('.data-table .data-table-expanded')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Invite member' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add directly', exact: true }).click();
  const add = page.getByRole('dialog', { name: /Add directly.*Demo Roster/ });
  await expect(add.getByRole('button', { name: 'Add directly', exact: true })).toBeDisabled();
  await expect(add.getByLabel('Your password')).toHaveCount(0);
  await add.getByRole('searchbox', { name: 'Search registered accounts' }).fill('El');
  await expect(add.getByText('Type at least 3 characters.')).toBeVisible();
  expect(candidateSearches).toEqual([]);
  await add.getByRole('searchbox', { name: 'Search registered accounts' }).fill('Eligible');
  await add.getByRole('button', { name: /Eligible Fixture/ }).click();
  await add.getByLabel('Your password').fill(password);
  const box = await add.boundingBox();
  expect((box?.width ?? Infinity) < 320 && (box?.height ?? Infinity) < 844).toBe(true);
  await page.screenshot({ path: info.outputPath('members-add-proof-320.png'), animations: 'disabled' });
  await add.getByRole('button', { name: 'Add directly', exact: true }).click();
  await expect(add).toHaveCount(0);
  expect(writes[0]).toEqual({ path: 'admission', body: { candidate_id: invitee.id, password } });

  await page.getByRole('button', { name: 'Team actions' }).click();
  await page.getByRole('menuitem', { name: 'Transfer ownership' }).click();
  await page.getByRole('button', { name: /Roster Fixture Offline/ }).click();
  await page.getByRole('button', { name: 'Review transfer' }).click();
  const confirm = page.getByRole('dialog', { name: 'Confirm ownership transfer' });
  await expect(confirm.getByRole('button', { name: 'Send transfer request' })).toBeDisabled();
  await confirm.getByLabel('Type Demo Roster to confirm').fill('Demo Roster');
  await confirm.getByLabel('Your password').fill(password);
  const send = confirm.getByRole('button', { name: 'Send transfer request' });
  const back = confirm.getByRole('button', { name: 'Back', exact: true });
  const confirmPrimary = await send.boundingBox();
  const confirmSecondary = await back.boundingBox();
  expect(confirmPrimary && confirmSecondary && confirmPrimary.width > confirmSecondary.width && confirmPrimary.height < 54).toBe(true);
  await page.screenshot({ path: info.outputPath('members-transfer-proof-320.png'), animations: 'disabled' });
  await confirm.getByRole('button', { name: 'Send transfer request' }).click();
  await expect(page.getByText('Pending acceptance', { exact: true })).toBeVisible();
  expect(writes).toEqual([{ path: 'admission', body: { candidate_id: invitee.id, password } }, {
    path: 'ownership', body: { recipient_id: offline.id, confirmation: 'Demo Roster', password },
  }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  asRecipient = true;
  await page.reload();
  await page.getByRole('button', { name: 'Accept ownership', exact: true }).click();
  const accept = page.getByRole('dialog', { name: 'Accept ownership' });
  await accept.getByLabel('Your password').fill(password);
  await accept.getByRole('button', { name: 'Accept ownership', exact: true }).click();
  await expect(accept).toHaveCount(0);
  expect(writes.at(-1)).toEqual({ path: 'accept', body: { password } });
});

test('member scroll loads one scoped page at a time and only reveals the last marker after scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const reads: number[] = [];
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { ...owner, email: 'owner@example.test', can_use_instance: false, active_team_id: team,
      navigation: { users: true }, teams: [{ id: team, name: 'Demo Roster' }] },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(new RegExp('/api/v1/teams/' + team + '/users(?:\\?.*)?$'), (route) => {
    const current = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
    reads.push(current);
    const data = (current === 1 ? Array.from({ length: 25 }, (_, index) => index + 1) : [26, 27]).map((index) =>
      ({ id: fixtureId(index + 900), name: 'Synthetic member ' + index, email: 'member' + index + '@example.test' }));
    return route.fulfill({ json: { data, meta: { current_page: current, last_page: 2, total: 27, per_page: 25, can_manage_access: false } } });
  });
  await page.goto('/teams?lang=en');
  await expect(page).toHaveURL((url) => url.pathname === '/teams/' + team);
  const scroll = page.locator('.team-roster-panel .data-table-viewport');
  await expect(scroll.getByRole('row')).toHaveCount(26);
  await expect(page.getByText('End of member list')).toHaveCount(0);
  expect(reads).toEqual([1]);
  await scroll.hover();
  await page.mouse.wheel(0, 2500);
  await expect(scroll.getByRole('row')).toHaveCount(28);
  await page.mouse.wheel(0, 400);
  await expect(page.getByText('End of member list')).toBeVisible();
  expect(reads).toEqual([1, 2]);
});

test('Members toolbar reflows without clipping and writes scoped filters, sort and export URLs', async ({ page }) => {
  const scopedRequests: URLSearchParams[] = [];
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { ...owner, email: 'owner@example.test', can_use_instance: true, active_team_id: null,
      navigation: { users: true }, teams: [{ id: team, name: 'Demo Roster' }] },
    meta: { account_preferences: { locale: 'en', theme: 'dark', timezone: 'Asia/Jakarta' } },
  } }));
  await page.route(new RegExp('/api/v1/teams/' + team + '/users(?:\\?.*)?$'), (route) => {
    scopedRequests.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: {
      data: [{ ...offline, account_status: 'active', is_owner: false, is_team_admin: true }],
      meta: { current_page: 1, last_page: 1, total: 1, per_page: 25, can_manage_access: false,
        can_filter_member_details: true, can_export: true, can_export_xlsx: true },
    } });
  });
  await page.route(`**/api/v1/teams/${team}/users/admission`, (route) => route.fulfill({ json: {
    data: { can_invite: false, can_add_directly: true, requires_totp: false },
  } }));
  await page.route(`**/api/v1/teams/${team}/ownership-transfer`, (route) => route.fulfill({ status: 403 }));
  await page.goto(`/teams/${team}?lang=en`);
  const toolbar = page.locator('.team-roster-toolbar');
  const search = toolbar.getByRole('searchbox', { name: 'Search name or email' });
  const filter = toolbar.getByRole('combobox', { name: 'Team role' });
  const status = toolbar.getByRole('combobox', { name: 'Account status' });
  const columns = toolbar.getByRole('button', { name: 'Columns' });
  const exportButton = toolbar.getByRole('button', { name: 'Export' });
  await expect(search).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(filter).toBeVisible();
    await expect(status).toBeVisible();
    await expect(columns).toBeVisible();
    await expect(exportButton).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Add directly' })).toBeVisible();
    await expect(toolbar.getByRole('button', { name: 'Invite member' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const last = await columns.boundingBox();
    const previous = await exportButton.boundingBox();
    expect(last!.x + last!.width).toBeGreaterThan(previous!.x + previous!.width);
  }
  await filter.selectOption('admin');
  await status.selectOption('active');
  await page.locator('th[data-column=status]').getByRole('button').click();
  await expect.poll(() => scopedRequests.at(-1)?.get('sort')).toBe('status_asc');
  expect(scopedRequests.at(-1)?.get('role')).toBe('admin');
  expect(scopedRequests.at(-1)?.get('status')).toBe('active');
  await exportButton.click();
  await expect(page.getByRole('menuitem', { name: 'Export XLSX' })).toHaveAttribute('href',
    new RegExp('format=xlsx.*status=active.*role=admin.*sort=status_asc'));
  await page.keyboard.press('Escape');
  await columns.click();
  await page.getByRole('menuitemcheckbox', { name: 'Team role' }).click();
  await expect(page.locator('th[data-column=roles]')).toHaveCount(0);
  await expect(page.getByText('End of member list')).toHaveCount(0);
});
