import { expect, test } from '@playwright/test';

const pending = { id: 7, reason: 'I need to review invitations.', status: 'pending', requested_at: '2026-12-15T03:00:00Z', resolved_at: null };
const resolved = { ...pending, status: 'resolved', resolved_at: '2026-12-15T03:15:00Z' };

test('a confirmed denied account can submit once, refresh, and reapply after review', async ({ page }) => {
  let submitted = 0;
  let status: typeof pending | typeof resolved | null = null;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden' } }));
  await page.route('**/api/v1/auth/access-request', async (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ reason: pending.reason });
      submitted++;
      status = pending;
      await route.fulfill({ status: 201, json: { data: status } });
    } else await route.fulfill({ json: { data: status } });
  });
  await page.goto('/portal/login');
  await expect(page.getByRole('heading', { name: 'You don’t have access to the Portal yet' })).toBeVisible();
  await expect(page.getByText('You’re signed in, but your account doesn’t have permission to open the Portal.')).toBeVisible();
  const panel = page.getByRole('region', { name: 'Request Portal access' });
  const reason = panel.getByRole('textbox', { name: 'Why do you need access?' });
  const send = panel.getByRole('button', { name: 'Send request' });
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
});

test('guest, unavailable session, and ineligible account cannot see the form', async ({ page }) => {
  let status = 401;
  let capabilityReads = 0;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status, json: { message: 'Not available' } }));
  await page.route('**/api/v1/auth/access-request', (route) => {
    capabilityReads++;
    return route.fulfill({ status: 403, json: { message: 'Forbidden' } });
  });
  await page.goto('/portal/login');
  await expect(page.locator('[name="identifier"]')).toBeVisible();
  expect(capabilityReads).toBe(0);
  status = 503;
  await page.reload();
  await expect(page.getByRole('button', { name: 'Check session again' })).toBeVisible();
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
  const user = { id: 9, name: 'Fixture requester', email: 'requester@example.test' };
  let closed = false;
  await page.route('**/api/v1/access-requests?*', (route) => {
    const status = new URL(route.request().url()).searchParams.get('status');
    const data = status === 'resolved' ? (closed ? [{ ...resolved, user }] : []) : (closed ? [] : [{ ...pending, user }]);
    return route.fulfill({ json: { data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length } } });
  });
  await page.route('**/api/v1/access-requests/7/resolve', (route) => {
    expect(route.request().method()).toBe('POST');
    closed = true;
    return route.fulfill({ json: { data: { ...resolved, user } } });
  });
  await page.goto('/portal/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/dashboard$/);
  await page.goto('/portal/users');
  const panel = page.getByRole('region', { name: 'Portal access requests' });
  await expect(panel.getByText(user.email)).toBeVisible();
  await panel.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(panel.getByText('Mark this request as reviewed? This does not grant Portal access.')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(panel.getByText('Request marked as reviewed.')).toBeVisible();
  await expect(panel.getByText('There are no requests awaiting review.')).toBeVisible();
  await panel.getByLabel('Request status').selectOption('resolved');
  await expect(panel.getByText(user.email)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(0);
});
