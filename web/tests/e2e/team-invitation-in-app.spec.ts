import { expect, test } from '../cross-app-test';
import { fixtureId } from '../support/fixture-id';

const invite = {
  id: fixtureId(51), team_name: 'Synthetic support team', inviter_name: 'Fixture operator',
  expires_at: '2030-01-01T12:00:00Z', status: 'pending',
};
const notice = { id: invite.id, type: 'team_invitation_received', created_at: '2026-12-18T06:00:00Z', read_at: null };

for (const width of [1440, 320]) {
  test(`bell invitation is read without acceptance and decision uses verified context at ${width}px`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    let marks = 0;
    let decisions = 0;
    await page.route((url) => url.pathname === '/api/v1/notifications', (route) => route.fulfill({
      json: { data: [marks ? { ...notice, read_at: notice.created_at } : notice], meta: { unread_count: marks ? 0 : 1, next_cursor: null } },
    }));
    await page.route(`**/api/v1/notifications/${invite.id}/read`, (route) => {
      marks++;
      return route.fulfill({ json: { data: { ...notice, read_at: notice.created_at }, meta: { unread_count: 0 } } });
    });
    await page.route(`**/api/v1/auth/team-invitations/in-app/${invite.id}`, (route) => route.fulfill({
      json: { data: { ...invite, status: decisions ? 'declined' : 'pending' } },
    }));
    await page.route(`**/api/v1/auth/team-invitations/in-app/${invite.id}/decline`, (route) => {
      decisions++;
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers()['x-expected-account']).toBeTruthy();
      expect(route.request().headers()['x-xsrf-token']).toBeTruthy();
      expect(route.request().postData()).toBeNull();
      return route.fulfill({ status: 204 });
    });
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    await bell.click();
    await page.getByRole('button', { name: /Team invitation received/ }).click();
    const modal = page.getByRole('dialog', { name: 'Team invitation', exact: true });
    await expect(modal.getByText(invite.team_name, { exact: true })).toBeVisible();
    await expect(modal.getByText(invite.inviter_name, { exact: true })).toBeVisible();
    await expect.poll(() => marks).toBe(1);
    expect(decisions).toBe(0);
    await modal.getByRole('button', { name: 'Decline invitation', exact: true }).click();
    await expect(modal.getByRole('button', { name: 'Back', exact: true })).toBeFocused();
    await modal.getByRole('button', { name: 'Back', exact: true }).click();
    expect(decisions).toBe(0);
    await modal.getByRole('button', { name: 'Decline invitation', exact: true }).click();
    await modal.getByRole('button', { name: 'Confirm decline', exact: true }).click();
    await expect(modal.getByRole('status')).toContainText('Invitation declined');
    expect(decisions).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(bell).toBeFocused();
    await bell.click();
    await page.getByRole('button', { name: /Team invitation received/ }).click();
    await expect(modal.getByRole('status')).toContainText('Invitation declined');
    await expect(modal.getByRole('button', { name: 'Accept invitation' })).toHaveCount(0);
    expect(decisions).toBe(1);
  });
}

test('an authenticated account without workspace access can review a bound pending invitation', async ({ page }) => {
  const accountId = fixtureId(5);
  let decisions = 0;
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 403, json: { message: 'Forbidden', account_id: accountId } }));
  await page.route('**/api/v1/auth/team-invitations/in-app', (route) => {
    expect(route.request().headers()['x-expected-account']).toBe(accountId);
    return route.fulfill({ json: { data: [invite] } });
  });
  await page.route(`**/api/v1/auth/team-invitations/in-app/${invite.id}`, (route) => route.fulfill({ json: { data: invite } }));
  await page.route(`**/api/v1/auth/team-invitations/in-app/${invite.id}/decline`, (route) => {
    decisions++;
    return route.fulfill({ status: 204 });
  });
  await page.goto('/login?lang=en');
  await expect(page.getByRole('heading', { name: 'Pending team invitations' })).toBeVisible();
  await page.getByRole('button', { name: invite.team_name, exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Team invitation', exact: true });
  await expect(modal.getByText(invite.team_name)).toBeVisible();
  expect(decisions).toBe(0);
  await modal.getByRole('button', { name: 'Decline invitation', exact: true }).click();
  await modal.getByRole('button', { name: 'Confirm decline', exact: true }).click();
  await expect(modal.getByRole('status')).toContainText('Invitation declined');
  await modal.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pending team invitations' })).toHaveCount(0);
  expect(decisions).toBe(1);
});

test('informational notifications open a detail dialog without navigating, while actionable approval retains its link', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const createdAt = '2026-12-18T06:00:00Z';
  await page.route((url) => url.pathname === '/api/v1/notifications', (route) => route.fulfill({
    json: { data: [
      { id: fixtureId(71), type: 'user_sign_in_factor_recovery_completed', created_at: createdAt, read_at: createdAt },
      { id: fixtureId(72), type: 'user_sign_in_factor_recovery_requested', created_at: createdAt, read_at: createdAt },
    ], meta: { unread_count: 0, next_cursor: null } },
  }));
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  const current = page.url();
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await expect(page.getByRole('link', { name: /Sign-in recovery approval requested/ })).toHaveAttribute('href', /\/account/);
  await page.getByRole('button', { name: /Sign-in recovery completed/ }).click();
  const details = page.getByRole('dialog', { name: 'Sign-in recovery completed', exact: true });
  await expect(details).toContainText('A sign-in factor recovery was completed for your account.');
  await expect(page).toHaveURL(current);
  await details.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeFocused();
});
