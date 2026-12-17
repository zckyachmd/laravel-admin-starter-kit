import { expect, test } from '../cross-app-test';

for (const width of [390, 1440]) {
  test('team assignment stays scoped to the selected drawer membership at ' + width, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Start with npm run test:e2e.');
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).pressSequentially(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    let assigned = false;
    let writes = 0;
    await page.route('**/api/v1/users/42', (route) => route.fulfill({ json: { data: {
      id: 42, name: 'Nara Lestari', email: 'nara@example.test', username: 'nara',
      teams: [{ id: 3, name: 'Editorial' }, { id: 4, name: 'Support' }],
      team_roles: [{ team_id: 3, roles: assigned ? ['Reviewer'] : [] }],
      role_manageable_team_ids: [3],
    } } }));
    await page.route('**/api/v1/teams/*/users/*/role-assignment**', (route) => {
      const request = route.request();
      expect(new URL(request.url()).pathname).toBe('/api/v1/teams/3/users/42/role-assignment');
      if (request.method() === 'PUT') {
        expect(request.headers()['x-expected-account']).toMatch(/^\d+$/);
        expect(request.postDataJSON()).toEqual({ password, role_id: 11, assigned: !assigned });
        writes++;
        assigned = !assigned;
        return route.fulfill({ json: { data: { role_id: 11, assigned } } });
      }
      return route.fulfill({ json: { data: { roles: [{ id: 11, name: 'Reviewer', permissions: [], assignable: true,
        assigned }], requires_totp: false }, meta: { last_page: 1 } } });
    });

    await page.goto('/users/42?lang=en');
    const drawer = page.getByRole('dialog', { name: 'User details' });
    const edit = drawer.getByRole('button', { name: 'Manage team roles · Editorial' });
    await expect(drawer.getByText('No roles assigned', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Manage team roles · Support' })).toHaveCount(0);
    await edit.click();

    const dialog = page.getByRole('dialog', { name: 'Manage access: Nara Lestari' });
    await expect(dialog).toContainText('Team: Editorial');
    await dialog.getByRole('button', { name: 'Assign: Reviewer' }).click();
    await dialog.getByLabel('Confirm your current password').pressSequentially(password);
    await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(dialog.getByText('Assigned', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(drawer.getByText('Reviewer', { exact: true })).toBeVisible();
    await expect(edit).toBeFocused();
    expect(writes).toBe(1);
    if (width === 1440) {
      await edit.click();
      await dialog.getByRole('button', { name: 'Remove: Reviewer' }).click();
      await dialog.getByLabel('Confirm your current password').pressSequentially(password);
      await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(dialog.getByRole('button', { name: 'Assign: Reviewer' })).toBeVisible();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(drawer.getByText('No roles assigned', { exact: true })).toBeVisible();
      expect(writes).toBe(2);
    }
  });
}
