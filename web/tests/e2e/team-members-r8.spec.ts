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
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { ...owner, email: 'owner@example.test', can_use_instance: true, active_team_id: null,
      navigation: { users: true }, teams: [{ id: team, name: 'Demo Roster' }] },
    meta: { account_preferences: { locale: 'en', theme: 'dark' } },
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
      data: search.get('q') ? [offline] : [offline, { ...owner, email: 'owner@example.test' }],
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
    return route.fulfill({ json: { data: { owner, can_start: true, requires_totp: false, pending: null } } });
  });

  await page.goto(`/teams/${team}?lang=en`);
  await expect(page.getByRole('heading', { name: /Team members.*Demo Roster/ })).toBeVisible();
  const avatar = page.getByRole('button', { name: /^Offline\. Last seen/ });
  await expect(avatar).toBeVisible();
  await avatar.focus();
  await expect(page.getByRole('tooltip')).toContainText('Offline');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('img', { name: 'Presence unavailable' })).toBeVisible();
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
  await page.screenshot({ path: info.outputPath('members-transfer-proof-320.png'), animations: 'disabled' });
  await confirm.getByRole('button', { name: 'Send transfer request' }).click();
  await expect(page.getByText('Pending acceptance', { exact: true })).toBeVisible();
  expect(writes).toEqual([{ path: 'admission', body: { candidate_id: invitee.id, password } }, {
    path: 'ownership', body: { recipient_id: offline.id, confirmation: 'Demo Roster', password },
  }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
