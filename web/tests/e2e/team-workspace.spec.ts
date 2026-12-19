import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const instanceNavigation = { users: true, roles: true, activity: true, audit_trail: false, settings: true, diagnostics: true };
const memberNavigation = { ...instanceNavigation, settings: false, diagnostics: false };
const observerNavigation = { ...memberNavigation, roles: false, activity: false };

test('switching teams keeps the session and fetches only the explicit new team directory', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const teams = [{ id: fixtureId(11), name: 'Design' }, { id: fixtureId(12), name: 'Support' }];
  let switchRequests = 0;
  const directoryRequests: string[] = [];

  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, can_use_instance: false, active_team_id: fixtureId(11), active_team_name: 'Design', teams, navigation: memberNavigation,
    } } });
  });
  await page.route('**/api/v1/auth/team', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ team_id: fixtureId(12) });
    expect(route.request().headers()['x-xsrf-token']).toBeTruthy();
    switchRequests++;
    return route.fulfill({ json: { data: { active_team_id: fixtureId(12), active_team_name: 'Support', navigation: memberNavigation } } });
  });
  await page.route(/\/api\/v1\/teams\/[0-9a-f-]+\/users\?/, (route) => {
    const isDesign = new URL(route.request().url()).pathname.includes(`/${fixtureId(11)}/`);
    directoryRequests.push(isDesign ? 'Design' : 'Support');
    return route.fulfill({ json: { data: [{ id: fixtureId(isDesign ? 22 : 23),
      name: isDesign ? 'Design Fixture' : 'Support Fixture',
      email: isDesign ? 'design@example.test' : 'support@example.test',
    }], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_manage_access: true } } });
  });
  const assignmentRequests: string[] = [];
  await page.route(/\/api\/v1\/teams\/[0-9a-f-]+\/users\/[0-9a-f-]+\/role-assignment(?:\?|$)/, (route) => {
    const path = new URL(route.request().url()).pathname;
    assignmentRequests.push(path);
    const permission = path.includes(`/${fixtureId(11)}/`) ? 'users.read' : 'activity.read';
    return route.fulfill({ json: {
      data: { roles: [{ id: 10, name: 'reviewer', permissions: [permission], assignable: true, assigned: false }], requires_totp: false },
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\?.*)?$/);
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('link', { name: 'Teams', exact: true }).click();
  await expect(page.getByText('Design Fixture', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Design Fixture', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Manage access', exact: true }).click();
  const access = page.getByRole('dialog', { name: /Manage access:/ });
  await expect(access).toContainText('Access scope: Team: Design');
  await expect(access.getByText('users.read', { exact: true })).toBeVisible();
  await access.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Switch team: Design' }).click();
  await page.getByRole('dialog', { name: 'Choose team' }).getByRole('button').filter({ has: page.getByText('Support', { exact: true }) }).click();
  await expect(page.getByText('Support Fixture', { exact: true })).toBeVisible();
  await expect(page.getByText('Design Fixture', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Actions for Support Fixture', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Manage access', exact: true }).click();
  await expect(access).toContainText('Access scope: Team: Support');
  await expect(access.getByText('activity.read', { exact: true })).toBeVisible();
  await expect(access.getByText('users.read', { exact: true })).toHaveCount(0);
  await access.getByRole('button', { name: 'Close', exact: true }).click();
  expect(assignmentRequests).toEqual([`/api/v1/teams/${fixtureId(11)}/users/${fixtureId(22)}/role-assignment`, `/api/v1/teams/${fixtureId(12)}/users/${fixtureId(23)}/role-assignment`]);
  await expect(page.getByRole('button', { name: 'Switch team: Support' })).toBeVisible();
  expect(directoryRequests).toEqual(['Design', 'Support']);
  expect(switchRequests).toBe(1);
});

test('team admission exposes consent by default and requires the server option for direct add', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  let direct = false;
  let capabilityReads = 0;
  let invited = 0;
  let added = 0;
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, can_use_instance: false, active_team_id: fixtureId(11), active_team_name: 'Design', teams: [{ id: fixtureId(11), name: 'Design' }],
    } } });
  });
  await page.route(`**/api/v1/teams/${fixtureId(11)}/users?*`, (route) =>
    route.fulfill({ json: { data: [], meta: { current_page: 1, last_page: 1, per_page: 25, total: 0 } } }));
  await page.route(`**/api/v1/teams/${fixtureId(11)}/users/admission`, (route) => {
    if (++capabilityReads === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { data: { can_invite: true, can_add_directly: direct, requires_totp: false } } });
  });
  for (const [path, status] of [['invitations', 202], ['admissions', 204]] as const) {
    await page.route(`**/api/v1/teams/${fixtureId(11)}/users/${path}`, (route) => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toEqual({ email: 'join@example.test', password });
      expect(route.request().headers()['x-xsrf-token']).toBeTruthy();
      if (path === 'invitations') invited++;
      else added++;
      return route.fulfill({ status });
    });
  }

  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('link', { name: 'Teams', exact: true }).click();

  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(page.getByText('Couldn’t load team admission options.')).toBeVisible();
  await retry.click();
  const invite = page.getByRole('button', { name: 'Invite member', exact: true });
  await expect(invite).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add directly' })).toHaveCount(0);
  await invite.click();
  const dialog = page.getByRole('dialog', { name: 'Invite member · Design' });
  await dialog.getByLabel('Registered email').fill('join@example.test');
  await dialog.getByLabel('Your password').fill(password);
  await dialog.getByRole('button', { name: 'Invite member', exact: true }).click();
  await expect(page.getByText('Invitation request received.', { exact: false })).toBeVisible();

  direct = true;
  await page.reload();
  await page.getByRole('button', { name: 'Add directly', exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add directly · Design' });
  await add.getByLabel('Registered email').fill('join@example.test');
  await add.getByLabel('Your password').fill(password);
  await add.getByRole('button', { name: 'Add directly', exact: true }).click();
  await expect(page.getByText('Team membership is active. No role was assigned.')).toBeVisible();
  expect({ invited, added }).toEqual({ invited: 1, added: 1 });
});

test('application admin can view a team directory without seeing team actions, then return to the application', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  let scope: string | null = null;
  const team = { id: fixtureId(25), name: 'Delivery', read_only: true };

  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, can_use_instance: true, teams: [team], active_team_id: scope,
      active_team_name: scope ? team.name : undefined, active_team_read_only: scope ? true : undefined,
      navigation: scope ? observerNavigation : instanceNavigation,
    } } });
  });
  await page.route(/\/api\/v1\/users\?/, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const body = await response.json();
    return route.fulfill({ response, json: {
      ...body, data: body.data.map((user: { email: string }) => user.email === 'browser-fixture@example.test'
        ? { ...user, platform_role: 'super-admin' } : user),
    } });
  });
  await page.route('**/api/v1/auth/team', (route) => {
    scope = route.request().postDataJSON().team_id;
    return route.fulfill({ json: { data: { active_team_id: scope, navigation: scope ? observerNavigation : instanceNavigation,
      ...(scope ? { active_team_name: team.name, active_team_read_only: true } : {}),
    } } });
  });
  await page.route('**/api/v1/teams/' + fixtureId(25) + '/users?**', (route) => route.fulfill({ json: {
    data: [{ id: fixtureId(40), name: 'Delivery Fixture', email: 'delivery@example.test' }],
    meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
  } }));
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  const login = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/login');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await login).status()).toBe(200);
  await expect(page).toHaveURL(/\/dashboard(?:\?.*)?$/);

  await page.getByRole('button', { name: 'Switch team: Application' }).click();
  await page.getByRole('dialog', { name: 'Choose team' }).getByRole('button', { name: 'Delivery Read only' }).click();
  await expect(page.getByRole('button', { name: 'Switch team: Delivery' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await page.goto('/teams/' + team.id + '?lang=en');
  await expect(page.getByText('Delivery Fixture', { exact: true })).toBeVisible();
  await expect(page.getByText('Read-only access', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download team directory' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Manage access/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Invite member' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: /Activity|Settings|Diagnostics/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Search commands', exact: true }).click();
  const commands = page.getByRole('dialog');
  await expect(commands.getByRole('option', { name: /Roles|Activity/ })).toHaveCount(0);
  await expect(commands.getByRole('option', { name: /Teams/ })).toBeVisible();
  await page.keyboard.press('Escape');


  await page.getByRole('button', { name: 'Switch team: Delivery' }).click();
  await page.getByRole('dialog', { name: 'Choose team' }).getByRole('button', { name: /Application-wide access/ }).click();
  await expect(page.getByRole('button', { name: 'Switch team: Application' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Diagnostics' })).toBeVisible();
  await nav.getByRole('link', { name: 'Teams', exact: true }).click();
  await expect(page.getByText('Delivery Fixture', { exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Roles', exact: true }).click();
  await page.getByText('Assignments and baseline access', { exact: true }).click();
  await page.getByRole('button', { name: 'Manage access · Browser Fixture Admin', exact: true }).click();
  const access = page.getByRole('dialog', { name: 'Manage access: Browser Fixture Admin' });
  await expect(access).toContainText('Access scope: Application');
  await expect(access).toContainText('Super Admin');
  await expect(access.getByRole('button', { name: /^(Assign|Remove):/ })).toHaveCount(0);
});

test('stale team page recovers without clearing search, language or section', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const pages: (string | null)[] = [];
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, can_use_instance: false, active_team_id: fixtureId(11), active_team_name: 'Design', teams: [{ id: fixtureId(11), name: 'Design' }],
    } } });
  });
  await page.route(`**/api/v1/teams/${fixtureId(11)}/users?*`, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const current = params.get('page');
    pages.push(current);
    expect(params.get('q')).toBe('Design');
    return route.fulfill({ json: {
      data: current === '2' ? [] : [{ id: fixtureId(22), name: 'Design Fixture', email: 'design@example.test' }],
      meta: { current_page: Number(current ?? 1), last_page: 1, per_page: 25, total: 1 },
    } });
  });
  await page.route(`**/api/v1/teams/${fixtureId(11)}/users/admission`, (route) => route.fulfill({ status: 404 }));

  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto('/teams?lang=en&q=Design&page=2');
  await expect(page).toHaveURL((url) => url.pathname === '/teams/' + fixtureId(11) && url.search === '?lang=en&q=Design');
  await expect(page.getByText('Design Fixture', { exact: true })).toBeVisible();
  await expect(page.getByText('Couldn’t load team admission options.')).toHaveCount(0);
  expect(pages).toEqual(['2', '1']);
});
