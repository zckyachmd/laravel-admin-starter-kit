import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

for (const width of [320, 390]) {
  test('an activity detail opens with changes collapsed every time at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.goto(prefix + '/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === prefix + '/dashboard');

    await page.route('**/api/v1/auth/session', (route) => route.fulfill({
      json: { data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } } },
    }));
    await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => route.fulfill({ json: { data: {
      id: fixtureId(42), name: 'Dea Prameswari', email: 'dea@example.test', is_disabled: true,
      is_admin: false, requires_setup: false, teams: [],
    } } }));
    await page.route(`**/api/v1/users/${fixtureId(42)}/history`, (route) => route.fulfill({ json: {
      data: [{
        id: 50, actor_name: 'Directory operator', occurred_at: '2026-12-12T07:32:00Z',
        event: 'status_changed', context: 'directory', reason: 'policy', reason_detail: 'Temporary access ended.',
        changes: [{ field: 'is_disabled', before: false, after: true }],
      }, {
        id: 49, actor_name: 'Directory operator', occurred_at: '2026-12-09T03:15:00Z',
        event: 'sessions_ended', context: 'security', sessions_ended: 2,
      }, {
        id: 48, actor_name: 'Team operator', occurred_at: '2026-12-03T03:10:00Z',
        event: 'team_member_added', context: 'teams', team_name: 'Operations',
      }],
      meta: { next_cursor: null },
    } }));

    await page.goto(prefix + `/users/${fixtureId(42)}?lang=en&from=q%3DDea&tab=history`);
    const drawer = page.getByRole('dialog', { name: 'User details' });
    const event = drawer.getByRole('button', { name: /Account disabled/i });
    await event.click();
    const dialog = page.getByRole('dialog', { name: /Account disabled/i });
    const changes = dialog.getByText('Changes', { exact: true });
    const before = dialog.getByText('Before', { exact: true });
    const reason = dialog.getByText('Temporary access ended.', { exact: true });
    const overlay = page.locator('.ui-dialog-overlay[data-dialog-layer="above-drawer"]');
    await expect(overlay).toBeVisible();
    const drawerLayer = Number(await page.locator('[data-slot="drawer-content"].user-detail-drawer')
      .evaluate((element) => getComputedStyle(element).zIndex));
    const overlayLayer = Number(await overlay.evaluate((element) => getComputedStyle(element).zIndex));
    expect(overlayLayer).toBeGreaterThan(drawerLayer);
    await expect(reason).toBeVisible();
    await expect(changes).toBeVisible();
    await expect(before).toBeHidden();
    expect((await reason.boundingBox())!.y).toBeLessThan((await changes.boundingBox())!.y);
    await changes.click();
    await expect(before).toBeVisible();
    const capture = process.env.USER_DRAWER_CAPTURE_DIR;
    if (capture) await page.screenshot({ path: capture + '/r11-history-expanded-' + width + '.png', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(event).toBeFocused();
    await expect(page).toHaveURL((url) => url.pathname === prefix + `/users/${fixtureId(42)}` && url.searchParams.get('tab') === 'history');
    await event.click();
    await expect(changes).toBeVisible();
    await expect(before).toBeHidden();
    if (capture) await page.screenshot({ path: capture + '/r11-history-collapsed-' + width + '.png', animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const membership = drawer.getByRole('button', { name: /Teams · Operations.*Member added/i });
    await membership.click();
    const membershipDetail = page.getByRole('dialog', { name: 'Member added' });
    await expect(membershipDetail.getByText('Teams · Operations', { exact: true })).toBeVisible();
    await expect(membershipDetail.getByText('Changes', { exact: true })).toHaveCount(0);
  });
}
