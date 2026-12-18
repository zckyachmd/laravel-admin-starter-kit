import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
const person = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test' };

for (const width of [390, 1440]) {
  test('read-only team roles link to the member filter in the active Teams scope at ' + width, async ({ page }) => {
    let activeTeam: string | null = null;
    await page.setViewportSize({ width, height: 800 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(7), name: 'Reviewer', email: 'operator@example.test', can_use_instance: true,
        active_team_id: activeTeam, active_team_name: activeTeam ? 'Editorial' : undefined, teams: [{ id: fixtureId(3), name: 'Editorial' }],
        navigation: { users: true, teams: true },
      },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ ...person, is_admin: false, is_disabled: false }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, can_export: false,
        stats: { total: 1, active: 1, disabled: 0, requires_setup: 0 } },
    } }));
    await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => route.fulfill({ json: { data: {
      ...person, is_admin: false, is_disabled: false, requires_setup: false,
      teams: [{ id: fixtureId(3), name: 'Editorial' }, { id: fixtureId(4), name: 'Support' }],
      team_roles: [{ team_id: fixtureId(3), roles: ['Reviewer'] }],
      role_manageable_team_ids: [fixtureId(3)],
    } } }));
    let assignments = 0;
    await page.route('**/api/v1/teams/*/users/*/role-assignment**', (route) => {
      assignments++;
      return route.abort();
    });
    await page.route(/\/api\/v1\/teams\/3\/users\?/, (route) => route.fulfill({ json: {
      data: [person], meta: { current_page: 1, last_page: 1, total: 1 },
    } }));

    await page.goto(prefix + '/users?lang=en');
    await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Actions for ' + person.name, exact: true }).click();
    await page.getByRole('menuitem', { name: 'View details', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'User details' });
    await expect(drawer.getByText('Reviewer', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: /Manage team roles/ })).toHaveCount(0);
    const open = drawer.getByRole('link', { name: 'View teams' });
    await expect(open).toHaveAttribute('href', prefix + '/teams?q=Nara+Lestari&lang=en');
    await open.click();
    await expect(page.getByText('Use the workspace switcher to choose a team.')).toBeVisible();
    await expect(drawer).toHaveCount(0);
    activeTeam = fixtureId(3);
    const filtered = page.waitForRequest((request) => new URL(request.url()).pathname === `/api/v1/teams/${fixtureId(3)}/users`);
    await page.reload();
    expect(new URL((await filtered).url()).searchParams.get('q')).toBe(person.name);
    await expect(page.getByRole('search').getByRole('searchbox')).toHaveValue(person.name);
    await expect(drawer).toHaveCount(0);
    expect(assignments).toBe(0);
  });
}
