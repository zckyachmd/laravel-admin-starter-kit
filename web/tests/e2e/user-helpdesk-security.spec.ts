import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const targets = [
  { id: fixtureId(41), name: 'Eligible Fixture', email: 'eligible@example.test', can_open_security: true },
  { id: fixtureId(42), name: 'Denied Fixture', email: 'denied@example.test', can_open_security: true },
  { id: fixtureId(43), name: 'Hidden Fixture', email: 'hidden@example.test' },
].map((account) => ({ ...account, platform_role: null, is_admin: false, is_disabled: false }));

test('delegated helpdesk uses scoped action hints without receiving factor metadata or status controls', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Helpdesk Fixture', email: 'helpdesk@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: targets, meta: { current_page: 1, last_page: 1, per_page: 25, total: targets.length, next_cursor: null, can_change_status: false,
      stats: { total: targets.length, active: targets.length, disabled: 0, requires_setup: 0 } },
  } }));
  await page.route(/\/api\/v1\/users\/[0-9a-f-]+$/, (route) => route.fulfill({ json: {
    data: targets.find(({ id }) => new URL(route.request().url()).pathname.endsWith('/' + id)),
  } }));
  await page.route(/\/api\/v1\/users\/[0-9a-f-]+\/security-recovery$/, (route) => {
    const allowed = new URL(route.request().url()).pathname.endsWith(`/${fixtureId(41)}/security-recovery`);
    return route.fulfill({ json: { data: {
      can_resend_verification: allowed, can_disable_passkeys: allowed, can_disable_totp: allowed,
    } } });
  });

  async function menu(name: string) {
    await page.getByRole('button', { name: 'Actions for ' + name }).click();
    return page.getByRole('menu', { name: 'Actions for ' + name });
  }

  await page.goto('/users?lang=en');
  await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
  const hidden = await menu('Hidden Fixture');
  await expect(hidden.getByRole('menuitem', { name: 'Security' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const allowed = await menu('Eligible Fixture');
  await expect(allowed.getByRole('menuitem', { name: /Activate|Deactivate/ })).toHaveCount(0);
  await allowed.getByRole('menuitem', { name: 'Security' }).click();
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await expect(drawer.getByRole('button', { name: 'Send verification', exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Recover passkey sign-in', exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Recover 2FA', exact: true })).toBeVisible();
  await expect(drawer.getByText('Unknown', { exact: true })).toHaveCount(3);
  await expect(drawer.getByRole('button', { name: 'Force logout' })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Close user details' }).click();

  const denied = await menu('Denied Fixture');
  const deniedCapability = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/${fixtureId(42)}/security-recovery`));
  await denied.getByRole('menuitem', { name: 'Security' }).click();
  await deniedCapability;
  await expect(drawer.getByText('Unknown', { exact: true })).toHaveCount(3);
  await expect(drawer.getByRole('button', { name: /Send verification|Recover passkey|Recover 2FA|Force logout/ })).toHaveCount(0);
});
