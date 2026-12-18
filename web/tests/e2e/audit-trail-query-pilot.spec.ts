import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
const audit = (url: URL) => url.pathname === '/api/v1/audit-trail';
const instanceEvent = { event: 'user_sessions_ended', occurred_at: '2026-12-17T01:00:00Z', actor_id: fixtureId(1), subject_user_id: fixtureId(2), sessions_ended: 2 };

async function openAudit(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(prefix + '/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Audit trail', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Audit trail', exact: true, level: 1 })).toBeVisible();
}

test('Audit keeps local filters and loaded rows during manual continuation retry, then restarts expired cursors', async ({ page }) => {
  const requested: (string | null)[] = [];
  await page.route(audit, (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.has('kind')).toBe(false);
    const cursor = params.get('cursor');
    requested.push(cursor);
    if (cursor === null) return route.fulfill({ json: { data: [instanceEvent], has_more: true, next_cursor: 'first-tail' } });
    if (cursor === 'first-tail' && requested.length === 2) return route.fulfill({ status: 503 });
    if (cursor === 'first-tail') return route.fulfill({ json: { data: [], has_more: true, next_cursor: 'after-empty' } });
    return route.fulfill({ status: 422 });
  });
  await openAudit(page);
  const first = page.getByText('User sessions ended by administrator', { exact: true });
  await expect(first).toBeVisible();
  const filters = page.getByRole('group', { name: 'Filter loaded records' });
  const more = page.getByRole('button', { name: 'Load more', exact: true });
  await filters.getByRole('button', { name: 'Changes', exact: true }).click();
  await expect(first).toHaveCount(0);
  await expect(more).toBeEnabled();
  await filters.getByRole('button', { name: 'All events', exact: true }).click();
  await expect(first).toBeVisible();
  expect(requested).toEqual([null]);

  await more.click();
  await expect(page.getByText('Could not load more records.', { exact: true })).toBeVisible();
  await expect(first).toBeVisible();
  expect(requested).toEqual([null, 'first-tail']);
  const resumed = page.waitForResponse((response) => response.status() === 200
    && new URL(response.url()).searchParams.get('cursor') === 'first-tail');
  await more.click();
  await resumed;
  await expect(more).toBeEnabled();
  await expect(first).toHaveCount(1);
  await more.click();
  const restart = page.getByRole('button', { name: 'Reload list', exact: true });
  await expect(restart).toBeVisible();
  const refreshed = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return audit(url) && !url.searchParams.has('cursor');
  });
  await restart.click();
  expect((await refreshed).status()).toBe(200);
  await expect(first).toHaveCount(1);
  expect(requested).toEqual([null, 'first-tail', 'first-tail', 'after-empty', null]);
});

test('Audit 429 keeps the cursor manual and a tail 404 discards all visible data', async ({ page }) => {
  const requested: (string | null)[] = [];
  await page.route(audit, (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    requested.push(cursor);
    if (cursor === null) return route.fulfill({ json: { data: [instanceEvent], has_more: true, next_cursor: 'retry-tail' } });
    return requested.length === 2 ? route.fulfill({ status: 429, headers: { 'Retry-After': '30' } }) : route.fulfill({ status: 404 });
  });
  await page.clock.install();
  await openAudit(page);
  const more = page.getByRole('button', { name: 'Load more', exact: true });
  const first = page.getByText('User sessions ended by administrator', { exact: true });
  await expect(first).toBeVisible();
  await more.click();
  await expect(page.getByText('Could not load more records.', { exact: true })).toBeVisible();
  await expect(more).toBeDisabled();
  await page.getByRole('button', { name: 'Lifecycle events', exact: true }).click();
  await expect(first).toBeVisible();
  expect(requested).toEqual([null, 'retry-tail']);

  await page.clock.fastForward(31_000);
  await expect(more).toBeEnabled();
  expect(requested).toEqual([null, 'retry-tail']);
  await more.click();
  await expect(page.getByText('You do not have access to this audit trail.', { exact: true })).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect(more).toHaveCount(0);
  expect(requested).toEqual([null, 'retry-tail', 'retry-tail']);
});

test('switching audit scope drops an unfinished instance page and never renders its privileged reasons in a team', async ({ page }) => {
  const teams = [{ id: fixtureId(12), name: 'Support' }];
  const navigation = { audit_trail: true };
  let teamId: string | null = null;
  const requested: [string, string | null][] = [];

  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: { ...payload.data, can_use_instance: true,
      active_team_id: teamId, active_team_name: teamId ? 'Support' : undefined, teams, navigation,
    } } });
  });
  await page.route('**/api/v1/auth/team', (route) => {
    expect(route.request().postDataJSON()).toEqual({ team_id: fixtureId(12) });
    teamId = fixtureId(12);
    return route.fulfill({ json: { data: { active_team_id: fixtureId(12), active_team_name: 'Support', navigation } } });
  });

  let release = () => {};
  let begun = () => {};
  let finished = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const appendBegan = new Promise<void>((resolve) => { begun = resolve; });
  const appendFinished = new Promise<void>((resolve) => { finished = resolve; });
  const instanceReason = 'Synthetic instance-only reason';
  const lateReason = 'Synthetic late private reason';
  const teamReason = 'Synthetic team redaction marker';
  await page.route((url) => audit(url) || url.pathname === `/api/v1/teams/${fixtureId(12)}/audit-trail`, async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    const cursor = searchParams.get('cursor');
    requested.push([pathname, cursor]);
    if (cursor) {
      begun();
      await hold;
      try {
        await route.fulfill({ json: { data: [{ ...instanceEvent, reason: lateReason }], has_more: false } });
      } catch {
        // The obsolete scope is allowed to abort.
      } finally {
        finished();
      }
      return;
    }
    return route.fulfill({ json: pathname.includes('/teams/')
      ? { data: [{ ...instanceEvent, subject_user_id: fixtureId(42), reason: teamReason }], has_more: false }
      : { data: [{ ...instanceEvent, reason: instanceReason }], has_more: true, next_cursor: 'instance-tail' } });
  });

  try {
    await openAudit(page);
    await page.locator('details summary').click();
    await expect(page.getByText(instanceReason, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Load more', exact: true }).click();
    await appendBegan;
    await page.getByRole('button', { name: 'Switch team: Application', exact: true }).click();
    await page.getByRole('dialog', { name: 'Choose team', exact: true }).getByRole('button', { name: 'Support', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Switch team: Support', exact: true })).toBeVisible();
    release();
    await appendFinished;
    await expect(page.getByText(instanceReason, { exact: true })).toHaveCount(0);
    await expect(page.getByText(lateReason, { exact: true })).toHaveCount(0);
    await page.locator('details summary').click();
    await expect(page.locator('details').getByText('42', { exact: true })).toBeVisible();
    await expect(page.getByText(teamReason, { exact: true })).toHaveCount(0);
    expect(requested).toEqual([
      ['/api/v1/audit-trail', null], ['/api/v1/audit-trail', 'instance-tail'], [`/api/v1/teams/${fixtureId(12)}/audit-trail`, null],
    ]);
  } finally {
    release();
  }
});
