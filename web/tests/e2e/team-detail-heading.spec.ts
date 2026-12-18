import { expect, test } from '../cross-app-test';
import { fixtureId } from '../support/fixture-id';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
const teamId = fixtureId(20);
const name = 'Customer Support and Operations';
const ends = ['', '/invitations', '/access-requests', '/activity', '/audit-trail'] as const;
const sections = ['Members', 'Invitations', 'Access requests', 'Activity', 'Audit trail'] as const;

for (const width of [320, 390, 768, 1440]) {
  test(`keeps one team identity and scoped tabs from each section at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 880 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: {
        id: fixtureId(7), name: 'Team detail fixture', email: 'fixture@example.test', can_use_instance: true,
        active_team_id: null, teams: [{ id: teamId, name }], navigation: { users: true, activity: true, audit_trail: true },
      },
      meta: { account_preferences: { locale: 'en', theme: width < 640 ? 'light' : 'dark' } },
    } }));
    await page.route(`**/api/v1/teams/${teamId}/workspace-navigation`, (route) => route.fulfill({ json: {
      data: { invitations: true, access_requests: true, activity: true, audit_trail: true },
    } }));
    await page.route(`**/api/v1/teams/${teamId}/users?*`, (route) => route.fulfill({ json: {
      data: [{ id: fixtureId(34), name: 'Eka Synthetic', is_team_admin: true, is_owner: true, team_roles: [] }],
      meta: { current_page: 1, last_page: 1, total: 1, per_page: 25, can_manage_access: false },
    } }));
    await page.route(`**/api/v1/teams/${teamId}/users/admission`, (route) => route.fulfill({ json: {
      data: { can_invite: false, can_add_directly: false, requires_totp: false },
    } }));
    for (const path of ends.slice(1)) {
      await page.route(`**/api/v1/teams/${teamId}${path}*`, (route) => route.fulfill({ json: {
        data: [], meta: { current_page: 1, last_page: 1, total: 0, per_page: 25 }, has_more: false,
      } }));
    }
    const teamPath = prefix + '/teams/' + teamId;
    await page.goto(teamPath + '?lang=en');
    const rail = page.getByRole('navigation', { name: 'Team sections' });
    for (const [index, title] of sections.entries()) {
      const link = rail.getByRole('link', { name: title, exact: true });
      if (index > 0) await link.press('Enter');
      await expect(page).toHaveURL((url) => url.pathname === teamPath + ends[index] && url.searchParams.get('lang') === 'en');
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();
      await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(rail.locator('[aria-current=page]')).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'All teams', exact: true })).toHaveAttribute('href', prefix + '/teams?lang=en');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const tool = index === 1 ? page.locator('.team-invitations-toolbar select').first()
        : index === 2 ? page.locator('.team-requests-toolbar select').first()
          : index > 2 ? page.locator('[data-team-event-tools] > button').first() : undefined;
      if (tool) {
        await expect(tool).toBeVisible();
        expect((await tool.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      const track = await rail.boundingBox();
      const active = await link.boundingBox();
      expect(!!track && !!active && active.x >= track.x - 1 && active.x + active.width <= track.x + track.width + 1).toBe(true);
      await page.screenshot({ path: info.outputPath(`team-section-${index}-${width}.png`), animations: 'disabled' });
    }
  });
}

test('a read-only team observer sees status and does not render unavailable section links', async ({ page }) => {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Observer', email: 'fixture@example.test', can_use_instance: true,
      active_team_id: null, teams: [{ id: teamId, name, read_only: true }], navigation: {} },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.goto(prefix + '/teams/' + teamId + '?lang=en');
  await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible();
  await expect(page.getByText('Read-only access', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Team sections' })).toHaveCount(0);
});
