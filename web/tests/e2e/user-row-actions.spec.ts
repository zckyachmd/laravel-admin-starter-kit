import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [320, 390, 1440]) {
  test('row action surfaces share authorized shortcuts and status remains in the row menu at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    const reviewer = { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', teams: [], navigation: { users: true, roles: true } };
    const member = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
      requires_setup: false, status_revision: 0, teams: [{ id: fixtureId(3), name: 'Operasional' }] };
    const self = { ...member, id: fixtureId(7), name: 'Reviewer' };
    const protectedUser = { ...member, id: fixtureId(43), name: 'Protected Admin', is_admin: true };
    const readOnlyMember = { ...member, id: fixtureId(44), name: 'Read-only Detail', status_revision: undefined };
    const data = [member, self, protectedUser, readOnlyMember];
    let writes = 0;
    page.on('request', (request) => {
      if (request.method() === 'PATCH' && new URL(request.url()).pathname.endsWith('/status')) writes++;
    });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: reviewer, meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: { data, meta: {
      current_page: 1, last_page: 1, per_page: 25, total: data.length, next_cursor: null, can_change_status: true,
    } } }));
    await page.route(/\/api\/v1\/users\/[0-9a-f-]+$/, (route) => route.fulfill({ json: {
      data: data.find((item) => route.request().url().endsWith('/' + item.id)),
    } }));
    await page.goto('/users?lang=en');
    const row = page.getByRole('row').filter({ hasText: member.name });
    const trigger = row.locator('[data-row-actions]');
    const menu = page.getByRole('menu', { name: /Nara Lestari/ });
    await trigger.click();
    expect((await menu.getByRole('menuitem').first().boundingBox())!.height).toBe(width < 720 ? 44 : 36);
    const actions = await menu.getByRole('menuitem').allTextContents();
    expect(actions).toEqual(expect.arrayContaining(['View details', 'Manage roles', 'Deactivate']));
    await expect(menu.getByRole('menuitem', { name: 'Team memberships', exact: true })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('authorized-row-actions.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    if (width > 400) {
      await row.getByRole('rowheader').click({ button: 'right' });
      await expect(menu.getByRole('menuitem')).toHaveText(actions);
      await page.keyboard.press('Escape');
    }
    await trigger.press('Shift+F10');
    await expect(menu.getByRole('menuitem')).toHaveText(actions);
    await menu.getByRole('menuitem', { name: 'View details', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'User details' });
    await expect(page).toHaveURL(/\/users\/42(?:\?|$)/);
    await expect(drawer.getByRole('heading', { name: 'Team memberships' })).toBeVisible();
    await expect(drawer.getByText('Operasional')).toBeVisible();
    expect(await drawer.locator('.user-detail-teams li').last().evaluate((node) => getComputedStyle(node).borderBlockEndWidth)).toBe('0px');
    await drawer.getByRole('link', { name: 'Overview' }).click();
    await expect(drawer.getByRole('button', { name: 'Deactivate' })).toHaveCount(0);
    await drawer.getByRole('button', { name: 'Close user details' }).click();
    await trigger.click();
    await menu.getByRole('menuitem', { name: 'Deactivate' }).click();
    const confirmation = page.getByRole('dialog', { name: 'Deactivate?' });
    await expect(confirmation.getByText(member.email)).toBeVisible();
    const cancel = confirmation.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeFocused();
    await cancel.click();
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(writes).toBe(0);
    for (const target of [self, protectedUser, readOnlyMember]) {
      await page.getByRole('row').filter({ hasText: target.name }).locator('[data-row-actions]').click();
      await expect(page.getByRole('menu').getByRole('menuitem', { name: /activate/i })).toHaveCount(0);
      await expect(page.getByRole('menu').getByRole('separator')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page.goto('/users/' + target.id + '?lang=en');
      await expect(drawer.getByRole('heading', { name: target.name })).toBeVisible();
      await expect(drawer.getByRole('button', { name: /activate/i })).toHaveCount(0);
      await page.goto('/users?lang=en');
    }
  });
}

for (const width of [390, 1440]) {
  test('each row menu entry point keeps regular actions together and separates the status change at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    const name = 'Ari Wijaya';
    const email = 'ari@example.test';
    const member = { id: fixtureId(42), name, email, is_admin: false, is_disabled: false,
      requires_setup: false, status_revision: 0, teams: [{ id: fixtureId(3), name: 'Operations' }],
      security: { email_verified: false, passkey_configured: true, totp_configured: true } };
    const restricted = { ...member, id: fixtureId(43), name: 'Dea Prameswari', email: 'dea@example.test', security: undefined, is_disabled: true };
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true },
        teams: [{ id: fixtureId(3), name: 'Operations' }] },
      meta: { account_preferences: { locale: 'en', theme: width === 390 ? 'dark' : 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [member, restricted], meta: { current_page: 1, last_page: 1, per_page: 25, total: 2,
        can_change_status: true, can_export: true, stats: { total: 2, active: 1, disabled: 1, requires_setup: 0 } },
    } }));
    await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => route.fulfill({ json: { data: {
      ...member, session_control: { can_end_all: true, requires_totp: false, active_sessions: 1 },
    } } }));
    await page.route(`**/api/v1/users/${fixtureId(42)}/security-recovery`, (route) => route.fulfill({ json: { data: {
      can_resend_verification: true, can_disable_passkeys: true, can_disable_totp: true,
    } } }));
    let writes = 0;
    let detailReads = 0;
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (/\/api\/v1\/users\/[0-9a-f-]+\//.test(path) && request.method() !== 'GET') writes++;
      if (/\/api\/v1\/users\/42(?:\/security-recovery)?$/.test(path)) detailReads++;
    });

    await page.goto('/users?lang=en');
    const row = page.getByRole('row').filter({ hasText: name });
    const trigger = row.getByRole('button', { name: 'Actions for ' + name, exact: true });
    const menu = page.getByRole('menu', { name: 'Actions for ' + name, exact: true });
    async function checkMenu() {
      await expect(page.getByRole('menu')).toHaveCount(1);
      await expect(menu.getByText('Actions for ' + name, { exact: true })).toBeVisible();
      await expect(menu.getByText('Access management', { exact: true })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Security', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem')).toHaveText([
        'View details', 'Account history', 'Manage roles', 'Team memberships', 'Security', 'Deactivate',
      ]);
      await expect(menu.getByRole('separator')).toHaveCount(1);
      const deactivate = menu.getByRole('menuitem', { name: 'Deactivate', exact: true });
      await expect(deactivate).toHaveAttribute('data-destructive', 'true');
      expect(await deactivate.evaluate((item) => item.previousElementSibling?.getAttribute('role'))).toBe('separator');
      await expect.poll(() => menu.evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true);
      await expect.poll(async () => {
        const box = await menu.boundingBox();
        return box !== null && box.x >= 0 && box.x + box.width <= width
          && box.y >= 0 && box.y + box.height <= 840;
      }).toBe(true);
    }
    await trigger.click();
    await checkMenu();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.screenshot({ path: info.outputPath('dropdown-screen.png'), animations: 'disabled' });
    await menu.screenshot({ path: info.outputPath('dropdown-menu.png'), animations: 'disabled' });
    const statusAction = menu.getByRole('menuitem', { name: 'Deactivate', exact: true });
    await page.keyboard.press('End');
    await expect(statusAction).toBeFocused();
    await expect(statusAction).toBeInViewport({ ratio: .8 });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click({ button: 'right' });
    await checkMenu();
    await expect(trigger).toHaveAttribute('data-context-open', 'true');
    await page.screenshot({ path: info.outputPath('context-screen.png'), animations: 'disabled' });
    await menu.screenshot({ path: info.outputPath('context-menu-action-button.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await row.getByRole('rowheader').click({ button: 'right' });
    await checkMenu();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();

    await trigger.press('Shift+F10');
    await checkMenu();
    expect(detailReads).toBe(0);
    await menu.getByRole('menuitem', { name: 'Security', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'User details' });
    const verify = drawer.getByRole('button', { name: 'Send verification', exact: true });
    await expect(drawer.getByRole('button', { name: 'Recover passkey sign-in' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Recover 2FA' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Force logout' })).toBeVisible();
    await verify.click();
    const confirmation = page.getByRole('dialog', { name: 'Send verification email?' });
    await expect(confirmation.getByText(email, { exact: false })).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(verify).toBeFocused();
    await drawer.getByRole('button', { name: 'Close user details' }).click();
    await expect(trigger).toBeFocused();
    expect(writes).toBe(0);

    await page.getByRole('button', { name: 'Actions for Dea Prameswari' }).click();
    const disabledMenu = page.getByRole('menu', { name: 'Actions for Dea Prameswari' });
    await expect(disabledMenu.getByRole('menuitem', { name: 'Security', exact: true })).toHaveCount(0);
    const activate = disabledMenu.getByRole('menuitem', { name: 'Activate', exact: true });
    await expect(activate).toBeVisible();
    await expect(activate).not.toHaveAttribute('data-destructive', 'true');
    await expect(disabledMenu.getByRole('separator')).toHaveCount(1);
    expect(await activate.evaluate((item) => item.previousElementSibling?.getAttribute('role'))).toBe('separator');
  });
}
