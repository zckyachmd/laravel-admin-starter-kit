import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

const approvalId = '12345678-1234-4234-8234-123456789abc';
const approval = { id: approvalId, factor: 'passkeys', approved: false, expires_at: '2099-01-01T12:00:00Z' };

async function fixtureSession(page: Page) {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
    meta: { account_preferences: { locale: 'en', theme: 'system' } },
  } }));
}

test('operator cannot complete until holder approval is confirmed by the server', async ({ page }) => {
  await fixtureSession(page);
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [{ id: fixtureId(42), name: 'Fixture Member', email: 'member@example.test', is_admin: false, is_disabled: false,
      security: { email_verified: true, passkey_configured: true, totp_configured: true } }],
    meta: { current_page: 1, last_page: 1, per_page: 25, total: 1,
      stats: { total: 1, active: 1, disabled: 0, requires_setup: 0 }, can_change_status: false },
  } }));
  await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => route.fulfill({ json: {
    data: { id: fixtureId(42), name: 'Fixture Member', email: 'member@example.test', is_admin: false, is_disabled: false,
      security: { email_verified: true, passkey_configured: true, totp_configured: true } },
  } }));
  await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery`, (route) => route.fulfill({ json: { data: {
    can_resend_verification: false, can_disable_passkeys: true, can_disable_totp: false,
  } } }));
  let checks = 0;
  await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery/requests`, (route) => {
    expect(route.request().postDataJSON()).toEqual({ factor: 'passkeys' });
    expect(route.request().headers()['x-expected-account']).toBe(fixtureId(7));
    checks++;
    return route.fulfill({ status: 202, json: { data: approval } });
  });
  await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery/requests/` + approvalId + '/passkeys', (route) => {
    expect(route.request().method()).toBe('GET');
    expect(route.request().headers()['x-expected-account']).toBe(fixtureId(7));
    return route.fulfill({ json: { data: { ...approval, approved: true } } });
  });
  let completions = 0;
  await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery/disable-passkeys`, (route) => {
    completions++;
    const body = route.request().postDataJSON();
    expect({ approval_id: body.approval_id, reason: body.reason, reason_detail: body.reason_detail })
      .toEqual({ approval_id: approvalId, reason: 'account_recovery', reason_detail: 'Verified support case' });
    expect(route.request().headers()['x-expected-account']).toBe(fixtureId(7));
    return route.fulfill({ status: 204 });
  });
  await page.goto('/users?lang=en');
  await page.getByRole('button', { name: 'Actions for Fixture Member' }).click();
  await expect(page.getByRole('menuitem', { name: /Recover/ })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Security', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await expect(drawer.getByRole('button', { name: 'Recover 2FA' })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Recover passkey sign-in' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sign-in recovery' });
  const request = page.getByRole('dialog', { name: 'Request passkey recovery?' });
  expect(checks).toBe(0);
  await request.getByRole('button', { name: 'Request approval' }).click();
  await expect(dialog.getByText('Waiting for the account owner to approve.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Remove sign-in factor' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Check approval' }).click();
  await dialog.getByLabel('Your current password').fill('disposable fixture proof');
  await dialog.getByLabel('Your authenticator code').fill('123456');
  await dialog.getByLabel('Reason details').fill('Verified support case');
  await dialog.getByRole('button', { name: 'Remove sign-in factor' }).click();
  await expect(page.getByText('Sign-in factor removed. The user’s sessions have ended.').first()).toBeVisible();
  expect(completions).toBe(1);
  expect(checks).toBe(1);
});

test('owner independently approves a passkey-removal request without removing a factor', async ({ page }) => {
  await fixtureSession(page);
  await page.route('**/api/v1/account/factor-recovery', (route) => route.fulfill({ json: { data: [approval] } }));
  let approved = 0;
  await page.route('**/api/v1/account/factor-recovery/*/approve-totp', (route) => {
    approved++;
    expect(route.request().headers()['x-expected-account']).toBe(fixtureId(7));
    expect(Object.keys(route.request().postDataJSON()).sort()).toEqual(['password', 'totp_code']);
    return route.fulfill({ status: 204 });
  });
  await page.goto('/account?lang=en#account-security');
  const panel = page.getByRole('region', { name: 'Sign-in recovery requests' });
  await panel.getByRole('button', { name: 'Review approval' }).click();
  await panel.getByLabel('Current password').fill('disposable fixture proof');
  await panel.getByLabel('Authenticator code').fill('123456');
  await panel.getByRole('button', { name: 'Approve with authenticator' }).click();
  await expect(panel.getByText('Approved; waiting for your administrator')).toBeVisible();
  expect(approved).toBe(1);
});
