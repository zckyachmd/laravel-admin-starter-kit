import { expect, test } from '../cross-app-test';

for (const width of [320, 390, 1440]) {
  test('row action surfaces share authorized shortcuts and status remains in the row menu at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    const reviewer = { id: 7, name: 'Reviewer', email: 'reviewer@example.test', teams: [], navigation: { users: true, roles: true } };
    const member = { id: 42, name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false,
      requires_setup: false, status_revision: 0, teams: [{ id: 3, name: 'Operasional' }] };
    const self = { ...member, id: 7, name: 'Reviewer' };
    const protectedUser = { ...member, id: 43, name: 'Protected Admin', is_admin: true };
    const readOnlyMember = { ...member, id: 44, name: 'Read-only Detail', status_revision: undefined };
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
    await page.route(/\/api\/v1\/users\/\d+$/, (route) => route.fulfill({ json: {
      data: data.find((item) => route.request().url().endsWith('/' + item.id)),
    } }));
    await page.goto('/users?lang=en');
    const row = page.getByRole('row').filter({ hasText: member.name });
    const trigger = row.locator('[data-row-actions]');
    const menu = page.getByRole('menu', { name: /Nara Lestari/ });
    await trigger.click();
    expect((await menu.getByRole('menuitem').first().boundingBox())!.height).toBe(width < 720 ? 44 : 34);
    const actions = await menu.getByRole('menuitem').allTextContents();
    expect(actions).toEqual(expect.arrayContaining(['View details', 'Manage roles', 'Deactivate']));
    await expect(menu.getByRole('menuitem', { name: 'Teams', exact: true })).toHaveCount(0);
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
      await page.keyboard.press('Escape');
      await page.goto('/users/' + target.id + '?lang=en');
      await expect(drawer.getByRole('heading', { name: target.name })).toBeVisible();
      await expect(drawer.getByRole('button', { name: /activate/i })).toHaveCount(0);
      await page.goto('/users?lang=en');
    }
  });
}
