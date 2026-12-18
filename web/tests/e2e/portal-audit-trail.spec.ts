import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

test('opens the independently authorized audit trail by sidebar, command and deep link', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(prefix + '/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  const auditLink = nav.getByRole('link', { name: 'Audit trail', exact: true });
  await expect(auditLink).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Activity', exact: true })).toBeVisible();
  const listing = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/audit-trail');
  await auditLink.click();
  expect((await listing).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Audit trail', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'All events' })).toBeVisible();

  const response = await page.goto(prefix + '/audit-trail?lang=id');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Jejak audit', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Cari perintah', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Cari perintah' });
  await dialog.getByRole('combobox').fill('Jejak audit');
  await expect(dialog.getByRole('option', { name: /Jejak audit/ })).toHaveCount(1);
});

test('shows a recorded account status reason in authorized instance audit details', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(prefix + '/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto(prefix + '/users?lang=en');
  const row = page.getByRole('button', { name: 'Actions for Browser Fixture Member' });
  const modal = page.getByRole('dialog');
  const reason = 'Synthetic only <draft> ' + 'long-word-'.repeat(30).replaceAll('-', '');
  // Always restore the disposable test row before exiting.
  for (const action of ['Deactivate', 'Activate']) {
    await row.click();
    await page.getByRole('menuitem', { name: action, exact: true }).click();
    await modal.getByLabel('Reason category').click();
    await page.getByRole('option', { name: 'Account security', exact: true }).click();
    await modal.getByRole('textbox', { name: 'Reason', exact: true }).fill(action === 'Deactivate' ? reason : 'Restoring disposable fixture.');
    const updated = page.waitForResponse((response) => /\/api\/v1\/users\/[0-9a-f-]+\/status$/.test(response.url()) && response.request().method() === 'PATCH');
    await modal.getByRole('button', { name: action, exact: true }).click();
    expect((await updated).status()).toBe(200);
    await expect(modal).toHaveCount(0);
  }

  await page.goto(prefix + '/audit-trail?lang=id');
  await expect(page.getByRole('heading', { name: 'Jejak audit' })).toBeVisible();
  const detail = page.locator('details').filter({ hasText: reason });
  await detail.locator('summary').click();
  await expect(detail.getByText('Keamanan akun', { exact: true })).toBeVisible();
  await expect(detail.getByText(reason, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('shows authorized administrative session and factor events in the audit trail', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.goto(prefix + '/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.route('**/api/v1/audit-trail*', (route) => route.fulfill({ json: { data: [
    { event: 'user_sessions_ended', occurred_at: '2026-12-17T01:00:00Z', actor_id: fixtureId(1), subject_user_id: fixtureId(2),
      sessions_ended: 2, reason: 'Synthetic audit note' },
    { event: 'user_sign_in_factor_disabled', occurred_at: '2026-12-17T00:30:00Z', actor_id: fixtureId(1), subject_user_id: fixtureId(2),
      factor: 'totp', sessions_revoked: 0 },
  ], has_more: false } }));
  await page.goto(prefix + '/audit-trail?lang=en');
  const sessions = page.locator('details').filter({ hasText: 'User sessions ended by administrator' });
  await sessions.locator('summary').click();
  await expect(sessions.getByText('Synthetic audit note')).toBeVisible();
  await expect(sessions.getByText('2', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Changes', exact: true }).click();
  const recovery = page.locator('details').filter({ hasText: 'Sign-in method disabled after recovery' });
  await recovery.locator('summary').click();
  await expect(recovery.getByText('Authenticator (2FA)', { exact: true })).toBeVisible();
  await expect(recovery.getByText('Synthetic audit note')).toHaveCount(0);
});
