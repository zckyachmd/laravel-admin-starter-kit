import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const pending = { id: 7, reason: 'I need to review invitations.', status: 'pending', requested_at: '2026-12-15T03:00:00Z', resolved_at: null };
const resolved = { ...pending, status: 'resolved', resolved_at: '2026-12-15T03:15:00Z' };

test('a confirmed denied account can submit once, refresh, and reapply after review', async ({ page }) => {
  let submitted = 0;
  let teamReads = 0;
  let status: typeof pending | typeof resolved | null = null;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }));
  await page.route('**/api/v1/auth/access-request/teams*', (route) => {
    teamReads++;
    return route.fulfill({ status: 404 });
  });
  await page.route('**/api/v1/auth/access-request', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ reason: pending.reason });
      submitted++;
      status = pending;
      await route.fulfill({ status: 201, json: { data: status } });
    } else await route.fulfill({ json: { data: status, can_request_team: false, can_request_instance: true, request_eligibility: 'eligible', team_requests: [] } });
  });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'You don’t have access to the Portal yet' })).toBeVisible();
  await expect(page.getByText('You’re signed in, but your account doesn’t have permission to open the Portal.')).toBeVisible();
  const panel = page.getByRole('region', { name: 'Request Portal access' });
  const reason = panel.getByRole('textbox', { name: 'Why do you need access?' });
  const send = panel.getByRole('button', { name: 'Send request' });
  await expect(panel.getByRole('button', { name: 'Choose teams' })).toHaveCount(0);
  await expect(send).toBeDisabled();
  await reason.fill(pending.reason);
  await send.click();
  await expect(panel.getByText('Awaiting review')).toBeVisible();
  await expect(panel.locator('time')).toHaveAttribute('datetime', pending.requested_at);
  await expect(send).toHaveCount(0);
  expect(submitted).toBe(1);
  status = resolved;
  await panel.getByRole('button', { name: 'Refresh status' }).click();
  await expect(panel.getByText('Reviewed', { exact: true })).toBeVisible();
  await expect(reason).toBeEmpty();
  await expect(send).toBeDisabled();
  await reason.fill(pending.reason);
  await send.click();
  await expect(panel.getByText('Awaiting review')).toBeVisible();
  expect(submitted).toBe(2);
  expect(teamReads).toBe(0);
});

test('guest, unavailable session, and ineligible account cannot see the form', async ({ page }) => {
  let status = 401;
  let capabilityReads = 0;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status, json: { message: 'Not available' } }));
  await page.route('**/api/v1/auth/access-request', (route) => {
    capabilityReads++;
    return route.fulfill({ status: 403, json: { message: 'Forbidden' } });
  });
  await page.goto('/login');
  await expect(page.locator('[name="identifier"]')).toBeVisible();
  expect(capabilityReads).toBe(0);
  status = 503;
  await page.reload();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(capabilityReads).toBe(0);
  status = 403;
  const read = page.waitForResponse('**/api/v1/auth/access-request');
  await page.reload();
  expect((await read).status()).toBe(403);
  await expect(page.getByRole('region', { name: 'Request Portal access' })).toHaveCount(0);
});

test('an admin can close a request without granting any access', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm --prefix web run test:e2e.');
  const user = { id: fixtureId(9), name: 'Fixture requester', email: 'requester@example.test', email_verified: false };
  let closed = false;
  await page.route('**/api/v1/access-requests?*', (route) => {
    const status = new URL(route.request().url()).searchParams.get('status');
    const data = status === 'resolved' ? (closed ? [{ ...resolved, user: { ...user, email_verified: true } }] : []) : (closed ? [] : [{ ...pending, user }]);
    return route.fulfill({ json: { data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length } } });
  });
  await page.route('**/api/v1/access-requests/7/resolve', (route) => {
    expect(route.request().method()).toBe('POST');
    closed = true;
    return route.fulfill({ json: { data: { ...resolved, user } } });
  });
  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/access-requests');
  const panel = page.getByRole('region', { name: 'Portal access requests' });
  await expect(panel.getByText(user.email)).toBeVisible();
  await expect(panel.getByText('Email not verified', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(panel.getByText('Mark this request as reviewed? This does not grant Portal access.')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(panel.getByText('Request marked as reviewed.')).toBeVisible();
  await expect(panel.getByText('There are no requests awaiting review.')).toBeVisible();
  await panel.getByLabel('Request status').selectOption('resolved');
  await expect(panel.getByText(user.email)).toBeVisible();
  await expect(panel.getByText('Email verified', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(0);
});

test('a requester can submit to two teams and track each review independently', async ({ page }) => {
  const design = { ...pending, id: fixtureId(31), team_id: fixtureId(11), team_name: 'Design' };
  const support = { ...pending, id: fixtureId(32), team_id: fixtureId(12), team_name: 'Support' };
  const previous = { ...pending, id: fixtureId(33), team_id: fixtureId(13), team_name: 'Operations' };
  let records: (Omit<typeof previous, 'resolved_at'> & { resolved_at: string | null })[] = [previous];
  let submitted = 0;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }));
  await page.route('**/api/v1/auth/access-request/teams?*', (route) => route.fulfill({
    json: { data: [
      ...[design, support, previous].map(({ team_id, team_name }) => ({
        id: team_id, name: team_name, has_pending_request: records.some((record) => record.team_id === team_id && record.status === 'pending'),
      })),
    ], meta: { current_page: 1, last_page: 1, per_page: 25, total: 3 } },
  }));
  await page.route('**/api/v1/auth/access-request', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ reason: pending.reason, team_ids: [fixtureId(11), fixtureId(12)] });
      submitted++;
      records = [...records, design, support];
      await route.fulfill({ status: 201, json: { data: null, team_requests: [design, support] } });
    } else await route.fulfill({ json: { data: null, team_requests: records, can_request_instance: true, can_request_team: true } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=en');
  const panel = page.getByRole('region', { name: 'Request Portal access' });
  await panel.getByRole('button', { name: 'Choose teams' }).click();
  await expect(panel.getByRole('checkbox', { name: /Operations/ })).toBeDisabled();
  await panel.getByRole('checkbox', { name: 'Design', exact: true }).check();
  await panel.getByRole('checkbox', { name: 'Support', exact: true }).check();
  await panel.getByRole('textbox', { name: 'Why do you need access?' }).fill(pending.reason);
  await panel.getByRole('button', { name: 'Send request' }).click();
  await expect(panel.getByText('Design: Awaiting review')).toBeVisible();
  await expect(panel.getByText('Support: Awaiting review')).toBeVisible();
  await expect(panel.getByText('Operations: Awaiting review')).toBeVisible();
  expect(submitted).toBe(1);
  records = [previous, { ...design, status: resolved.status, resolved_at: resolved.resolved_at }, support];
  await panel.getByRole('button', { name: 'Refresh status' }).click();
  await expect(panel.getByText('Design: Reviewed')).toBeVisible();
  await expect(panel.getByText('Support: Awaiting review')).toBeVisible();
});

test('a conflicting team request refreshes the chosen target without replaying a write', async ({ page }) => {
  let posts = 0;
  let teamReads = 0;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }));
  await page.route('**/api/v1/auth/access-request/teams?*', (route) => {
    teamReads++;
    return route.fulfill({ json: {
      data: [{ id: fixtureId(11), name: 'Design', has_pending_request: posts > 0 }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
    } });
  });
  await page.route('**/api/v1/auth/access-request', (route) => {
    if (route.request().method() === 'POST') {
      posts++;
      expect(route.request().postDataJSON().team_ids).toEqual([11]);
      return route.fulfill({ status: 409, json: { message: 'Already pending' } });
    }
    return route.fulfill({ json: { data: null, team_requests: [], can_request_instance: false, can_request_team: true } });
  });
  await page.goto('/login?lang=en');
  const panel = page.getByRole('region', { name: 'Request Portal access' });
  await panel.getByRole('button', { name: 'Choose teams' }).click();
  await panel.getByRole('checkbox', { name: 'Design' }).check();
  await panel.getByRole('textbox', { name: 'Why do you need access?' }).fill(pending.reason);
  const send = panel.getByRole('button', { name: 'Send request' });
  await send.click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect(panel.getByRole('checkbox', { name: /Design/ })).toBeDisabled();
  await expect(send).toBeDisabled();
  expect(teamReads).toBe(2);
  expect(posts).toBe(1);
});
