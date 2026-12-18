import { expect, test } from '../cross-app-test';
import { fixtureId } from '../support/fixture-id';

test.use({ teamWorkspaceFixture: true });

for (const width of [320, 1440]) {
  test(`opens selected Team Audit details using the Users History pattern at ${width}px`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto('/teams?lang=en');
    await page.locator('[data-slot="page-heading-actions"]').getByRole('button', { name: 'Create team' }).click();
    const create = page.getByRole('dialog', { name: 'Create team' });
    await create.getByLabel('Team name').fill('Audit Visual Fixture');
    await create.getByRole('button', { name: 'Create team' }).click();
    await expect(create).toBeHidden();
    await page.route((url) => /\/api\/v1\/teams\/[^/]+\/audit-trail$/.test(url.pathname), (route) => route.fulfill({
      json: { data: [{
        event: 'team_member_removed', occurred_at: '2026-12-18T05:00:00Z', actor_id: fixtureId(1), subject_user_id: fixtureId(2),
        field: 'member', before: true, after: false, reason: 'Do not expose team reason outside contract',
      }], has_more: false },
    }));
    const row = page.getByRole('row').filter({ hasText: 'Audit Visual Fixture' });
    await row.getByRole('button', { name: /Actions/ }).click();
    await page.getByRole('menuitem', { name: /Audit trail/i }).click();
    const trigger = page.getByRole('button', { name: /Team member removed/ });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const detail = page.getByRole('dialog', { name: 'Team member removed' });
    await expect(detail).toContainText('Audit Visual Fixture');
    await expect(detail).toContainText('Actor ID');
    await expect(detail).toContainText('Account ID');
    await expect(detail).not.toContainText('Do not expose');
    await expect(detail.getByText('Team membership', { exact: true })).toBeHidden();
    await detail.locator('summary').click();
    await expect(detail.getByText('Team membership', { exact: true })).toBeVisible();
    await expect(detail.getByText('Before', { exact: true })).toBeVisible();
    await expect(detail.getByText('After', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
}
