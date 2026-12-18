import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

test('active-team requests expose quick decisions with a required rejection reason', async ({ page }) => {
  const actor = fixtureId(7);
  const team = fixtureId(22);
  const row = { id: 12, team_id: team, team_name: 'Scope', status: 'pending', reason: 'Fixture request.',
    requested_at: '2026-12-18T07:00:00Z', resolved_at: null,
    user: { id: fixtureId(8), name: 'Fixture Applicant', email: 'applicant@example.test', email_verified: true } };
  let decided = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/session*', (route) => route.fulfill({ json: {
    data: { id: actor, name: 'Reviewer', email: 'reviewer@example.test', active_team_id: team, active_team_name: 'Scope',
      teams: [{ id: team, name: 'Scope' }], navigation: { access_requests: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route('**/api/v1/auth/csrf', (route) => route.fulfill({ status: 204, headers: { 'Set-Cookie': 'XSRF-TOKEN=fixture; Path=/' } }));
  await page.route(`**/api/v1/teams/${team}/access-requests?*`, (route) => {
    const status = new URL(route.request().url()).searchParams.get('status');
    const rows = status === 'resolved' && decided ? [{ ...row, status: 'resolved', decision: 'rejected',
      decision_reason: 'Fixture rejection.' }] : status === 'pending' && !decided ? [row] : [];
    return route.fulfill({ json: { data: rows, meta: { current_page: 1, last_page: 1, per_page: 25, total: rows.length, can_approve: true, requires_totp: false } } });
  });
  await page.route(`**/api/v1/teams/${team}/access-requests/12/decision`, (route) => {
    expect(route.request().headers()['x-expected-account']).toBe(actor);
    expect(route.request().postDataJSON()).toEqual({ decision: 'rejected', password: 'synthetic-password', reason: 'Fixture rejection.' });
    decided = true;
    return route.fulfill({ json: { data: { ...row, status: 'resolved', decision: 'rejected' } } });
  });
  await page.goto('/access-requests?lang=en');
  await page.getByRole('button', { name: 'Actions: Fixture Applicant' }).click();
  await expect(page.getByRole('menuitem', { name: 'Approve' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Reject' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Reject' });
  await confirmation.getByLabel('Your password').fill('synthetic-password');
  const reject = confirmation.getByRole('button', { name: 'Reject', exact: true });
  await expect(reject).toBeDisabled();
  await confirmation.getByLabel('Rejection reason').fill('   ');
  await expect(reject).toBeDisabled();
  await confirmation.getByLabel('Rejection reason').fill(' Fixture rejection. ');
  await reject.click();
  await expect(confirmation).toHaveCount(0);
  await expect.poll(() => decided).toBe(true);
  await page.getByLabel('Status').selectOption('resolved');
  await page.getByRole('button', { name: 'Actions: Fixture Applicant' }).click();
  await expect(page.getByRole('menuitem', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Reject' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Request details' }).click();
  await expect(page.getByRole('dialog', { name: 'Request details' })).toContainText('Fixture rejection.');
});
