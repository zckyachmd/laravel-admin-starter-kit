import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

test('pending invitation revocation requires a reason and terminal rows offer details only on mobile', async ({ page }) => {
  const account = fixtureId(7);
  const team = fixtureId(22);
  const invitation = fixtureId(31);
  const row = { id: invitation, status: 'pending', can_revoke: true, issuer_name: 'Team Admin', recipient_name: 'Reviewer Fixture',
    issued_at: '2026-12-18T07:00:00Z', expires_at: '2026-12-18T07:30:00Z', revoked_at: null,
    revoked_by_name: null, revocation_reason: null };
  let revoked = false;
  await page.setViewportSize({ width: 320, height: 750 });
  await page.route('**/api/v1/auth/session*', (route) => route.fulfill({ json: {
    data: { id: account, name: 'Team Admin', email: 'admin@example.test', active_team_id: team, active_team_name: 'Design',
      teams: [{ id: team, name: 'Design' }], navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(`**/api/v1/teams/${team}/workspace-navigation`, (route) => route.fulfill({ json: {
    data: { invitations: true, access_requests: false, activity: false, audit_trail: false },
  } }));
  await page.route(`**/api/v1/teams/${team}/users/admission`, (route) => route.fulfill({ json: {
    data: { can_invite: false, can_add_directly: true, requires_totp: false },
  } }));
  await page.route('**/api/v1/auth/csrf', (route) => route.fulfill({ status: 204, headers: { 'Set-Cookie': 'XSRF-TOKEN=fixture; Path=/' } }));
  const terminal = { ...row, status: 'revoked', can_revoke: false, revoked_at: '2026-12-18T07:12:00Z',
    revoked_by_name: 'Team Admin', revocation_reason: 'Duplicate fixture.' };
  await page.route(`**/api/v1/teams/${team}/invitations?*`, (route) => route.fulfill({ json: {
    data: [revoked ? terminal : row], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 },
  } }));
  await page.route(`**/api/v1/teams/${team}/invitations/${invitation}/revoke`, (route) => {
    expect(route.request().headers()['x-expected-account']).toBe(account);
    expect(route.request().postDataJSON()).toEqual({ reason: 'Duplicate fixture.' });
    revoked = true;
    return route.fulfill({ json: { data: terminal } });
  });
  await page.goto(`/teams/${team}/invitations?lang=en`);
  await expect(page.getByRole('button', { name: 'Add directly' })).toHaveCount(0);
  const trigger = page.getByRole('button', { name: 'Actions: Reviewer Fixture' });
  await trigger.click();
  await expect(page.getByRole('menu').getByRole('separator')).toHaveCount(1);
  await page.getByRole('menuitem', { name: 'Revoke invitation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Revoke invitation' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(dialog).toContainText('Active memberships are not changed.');
  const submit = dialog.getByRole('button', { name: 'Revoke invitation' });
  await dialog.getByLabel('Reason (required)').fill('   ');
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Reason (required)').fill(' Duplicate fixture. ');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => revoked).toBe(true);
  await trigger.click();
  await expect(page.getByRole('menuitem', { name: 'Revoke invitation' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Invitation details' }).click();
  await expect(page.getByRole('dialog', { name: 'Invitation details' })).toContainText('Duplicate fixture.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
