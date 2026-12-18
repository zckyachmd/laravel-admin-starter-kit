import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

const activity = /\/api\/v1\/activity\?/;
const row = (actor: string) => ({ actor_id: fixtureId(1), actor_name: actor, event: 'module_visited', module: 'dashboard', occurred_at: '2026-12-17T00:00:00Z' });

async function openActivity(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
}

test('Activity only retries its failed append when requested, and an expired cursor restarts at page one', async ({ page }) => {
  const requested: (string | null)[] = [];
  await page.route(activity, (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    requested.push(cursor);
    if (cursor === null) return route.fulfill({ json: { data: [row('Initial activity')], has_more: true, next_cursor: 'step-a' } });
    if (cursor === 'step-a' && requested.length === 2) return route.fulfill({ status: 503 });
    if (cursor === 'step-a') return route.fulfill({ json: { data: [], has_more: true, next_cursor: 'step-b' } });
    return route.fulfill({ status: 422 });
  });
  await openActivity(page);
  const more = page.getByRole('button', { name: 'Load more', exact: true });
  const first = page.getByText('Initial activity', { exact: true });
  await expect(first).toBeVisible();
  await more.click();
  await expect(page.getByText('Could not load more activity. Try again.')).toBeVisible();
  await expect(first).toBeVisible();
  expect(requested).toEqual([null, 'step-a']);

  await more.click();
  await expect(page.getByText('Could not load more activity. Try again.')).toHaveCount(0);
  await expect(first).toHaveCount(1);
  await more.click();
  const restart = page.getByRole('button', { name: 'Refresh activity', exact: true });
  await expect(restart).toBeVisible();
  const fresh = page.waitForResponse((response) => activity.test(response.url()) && !new URL(response.url()).searchParams.has('cursor'));
  await restart.click();
  expect((await fresh).status()).toBe(200);
  await expect(first).toHaveCount(1);
  expect(requested).toEqual([null, 'step-a', 'step-a', 'step-b', null]);
});

test('Activity respects Retry-After across filter changes without automatic replay, then discards forbidden rows', async ({ page }) => {
  const requested: [string | null, string | null][] = [];
  await page.route(activity, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const cursor = params.get('cursor');
    requested.push([params.get('kind'), cursor]);
    if (requested.length === 1) return route.fulfill({ status: 429, headers: { 'Retry-After': '30' } });
    if (cursor) return route.fulfill({ status: 403 });
    return route.fulfill({ json: { data: [row('Restricted history')], has_more: true, next_cursor: 'tail' } });
  });
  await page.clock.install();
  await openActivity(page);
  const filter = page.getByRole('group', { name: 'Filter activity' });
  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(retry).toBeDisabled();
  await filter.getByRole('button', { name: 'Visits', exact: true }).click();
  await expect(retry).toBeDisabled();
  expect(requested).toEqual([['all', null]]);

  await page.clock.fastForward(31_000);
  await expect(retry).toBeEnabled();
  expect(requested).toEqual([['all', null]]);
  await retry.click();
  const privateRow = page.getByText('Restricted history', { exact: true });
  await expect(privateRow).toBeVisible();
  await page.getByRole('button', { name: 'Load more', exact: true }).click();
  await expect(page.getByText('You do not have permission to view Portal activity.')).toBeVisible();
  await expect(privateRow).toHaveCount(0);
  expect(requested).toEqual([['all', null], ['visits', null], ['visits', 'tail']]);
});

test('switching Activity teams removes the old rows and drops an in-flight append', async ({ page }) => {
  const teams = [{ id: fixtureId(11), name: 'Design' }, { id: fixtureId(12), name: 'Support' }];
  let scope = fixtureId(11);
  const navigation = { activity: true };
  const requested: [string, string | null][] = [];
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, active_team_id: scope, active_team_name: teams.find(({ id }) => id === scope)?.name, teams, navigation,
    } } });
  });
  await page.route('**/api/v1/auth/team', (route) => {
    expect(route.request().postDataJSON()).toEqual({ team_id: fixtureId(12) });
    scope = fixtureId(12);
    return route.fulfill({ json: { data: { active_team_id: fixtureId(12), active_team_name: 'Support', navigation } } });
  });
  let release = () => {};
  let begun = () => {};
  let finished = () => {};
  const appendFinished = new Promise<void>((resolve) => { finished = resolve; });
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const appendBegan = new Promise<void>((resolve) => { begun = resolve; });
  await page.route(/\/api\/v1\/teams\/[0-9a-f-]+\/activity\?/, async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    const cursor = searchParams.get('cursor');
    requested.push([pathname, cursor]);
    if (cursor) {
      begun();
      await hold;
      try {
        await route.fulfill({ json: { data: [row('Late Design Activity')], has_more: false } });
      } catch {
        // The old scope is allowed to abort this request.
      } finally {
        finished();
      }
      return;
    }
    return route.fulfill({ json: pathname.includes(`/${fixtureId(11)}/`)
      ? { data: [row('Design Activity')], has_more: true, next_cursor: 'design-tail' }
      : { data: [row('Support Activity')], has_more: false } });
  });
  try {
    await openActivity(page);
    await expect(page.getByText('Design Activity', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Load more', exact: true }).click();
    await appendBegan;
    await page.getByRole('button', { name: 'Switch team: Design', exact: true }).click();
    await page.getByRole('dialog', { name: 'Choose team', exact: true }).getByRole('button', { name: 'Support', exact: true }).click();
    await expect(page.getByText('Support Activity', { exact: true })).toBeVisible();
    await expect(page.getByText('Design Activity', { exact: true })).toHaveCount(0);
    release();
    await appendFinished;
    await expect(page.getByText('Late Design Activity', { exact: true })).toHaveCount(0);
    expect(requested).toEqual([
      [`/api/v1/teams/${fixtureId(11)}/activity`, null],
      [`/api/v1/teams/${fixtureId(11)}/activity`, 'design-tail'],
      [`/api/v1/teams/${fixtureId(12)}/activity`, null],
    ]);
  } finally {
    release();
  }
});

test('an unauthorized Activity continuation expires the session instead of retaining rows', async ({ page }) => {
  let expired = false;
  await page.route('**/api/v1/auth/session', (route) => expired ? route.fulfill({ status: 401 }) : route.continue());
  await page.route(activity, (route) => {
    if (new URL(route.request().url()).searchParams.has('cursor')) {
      expired = true;
      return route.fulfill({ status: 401 });
    }
    return route.fulfill({ json: { data: [row('Old account activity')], has_more: true, next_cursor: 'expired-session' } });
  });
  await openActivity(page);
  const oldRow = page.getByText('Old account activity', { exact: true });
  await expect(oldRow).toBeVisible();
  await page.getByRole('button', { name: 'Load more', exact: true }).click();
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(oldRow).toHaveCount(0);
});

test('a team Activity continuation returning 404 clears the previous rows without signing out', async ({ page }) => {
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: { ...payload.data,
      active_team_id: fixtureId(11), active_team_name: 'Design', teams: [{ id: fixtureId(11), name: 'Design' }], navigation: { activity: true },
    } } });
  });
  await page.route(`**/api/v1/teams/${fixtureId(11)}/activity?*`, (route) => {
    if (new URL(route.request().url()).searchParams.has('cursor')) return route.fulfill({ status: 404 });
    return route.fulfill({ json: { data: [row('Previous team activity')], has_more: true, next_cursor: 'old-team' } });
  });

  await openActivity(page);
  const oldRow = page.getByText('Previous team activity', { exact: true });
  await expect(oldRow).toBeVisible();
  await page.getByRole('button', { name: 'Load more', exact: true }).click();
  await expect(page.getByText('You do not have permission to view Portal activity.')).toBeVisible();
  await expect(oldRow).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load more', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/activity(?:\?|$)/);
});


test('team activity detail uses safe module context, viewer time and collapsed changes', async ({ page }) => {
  const team = fixtureId(11);
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: { ...payload.data,
      active_team_id: team, active_team_name: 'Design', teams: [{ id: team, name: 'Design' }], navigation: { activity: true },
    } } });
  });
  await page.route(`**/api/v1/teams/${team}/activity?*`, (route) => route.fulfill({ json: {
    data: [{
      ...row('Ada Reviewer'), event: 'team_role_assignment_changed', module: 'roles', subject_name: 'Ari Member',
      changes: [{ field: 'assigned', before: false, after: true }],
    }],
    has_more: false,
  } }));
  await openActivity(page);
  const event = page.getByRole('button', { name: /Roles.*Ada Reviewer.*Changed a role assignment/ });
  await event.click();
  const dialog = page.getByRole('dialog', { name: 'Changed a role assignment' });
  await expect(dialog.getByText('/roles', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Ari Member', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Before', { exact: true })).toBeHidden();
  await dialog.getByText('Changes', { exact: true }).click();
  await expect(dialog.getByText('Before', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(event).toBeFocused();
});
