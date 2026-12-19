import { expect, test } from '../cross-app-test';

test.use({ teamWorkspaceFixture: true });

test('the Super Admin can open and edit App Roles in Application with Teams enabled', async ({ page }, info) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD!;
  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Roles', exact: true }).click();
  await expect(page).toHaveURL(/\/roles$/);
  const roles = page.getByRole('region', { name: 'Role definitions' });
  await expect(roles.getByRole('button', { name: 'Super Admin', exact: true })).toBeVisible();
  await expect(roles.getByRole('button', { name: 'Edit permissions: super-admin', exact: true })).toHaveCount(0);
  await roles.getByRole('button', { name: 'Create role' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Role name').fill('application-reviewer');
  await dialog.getByRole('checkbox', { name: 'View users', exact: true }).check();
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);
  await roles.getByRole('button', { name: 'Edit permissions: application-reviewer' }).click();
  await expect(dialog.getByLabel('Role name')).toHaveValue('application-reviewer');
  await dialog.getByLabel('Role name').fill('app-reviewer-updated');
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(roles.getByRole('button', { name: 'Edit permissions: app-reviewer-updated' })).toBeVisible();
  await roles.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: info.outputPath('application-role-index.png') });

  // Browsing a catalogue is not the global workspace action.
  let workspaceWrites = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === '/api/v1/auth/team') workspaceWrites++;
  });
  await page.getByRole('button', { name: 'Team roles', exact: true }).click();
  await expect(page.getByText('Browsing this team does not switch your workspace.')).toBeVisible();
  await expect(roles.getByRole('button', { name: 'Team Admin', exact: true })).toBeVisible();
  await expect(roles.getByRole('button', { name: 'app-reviewer-updated', exact: true })).toHaveCount(0);
  const members = roles.getByRole('link', { name: 'Open members' });
  await expect(members).toHaveAttribute('href', /\/teams\/[a-f0-9-]+$/);
  await roles.getByRole('button', { name: 'Choose a team' }).click();
  await page.getByRole('combobox', { name: 'Find a team' }).fill('Default');
  await expect(page.getByRole('option', { name: 'Default team' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Other Fixture Team' })).toHaveCount(0);
  await page.getByRole('option', { name: 'Default team' }).click();
  await expect(page.getByRole('button', { name: 'Choose a team' })).toBeFocused();
  await roles.getByRole('button', { name: 'fixture-roster-reader', exact: true }).click();
  await expect(roles.getByRole('button', { name: 'Edit permissions: fixture-roster-reader' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('team-role-index.png') });
  await expect(page.getByRole('button', { name: 'Switch team: Application' })).toBeVisible();
  await page.getByRole('button', { name: 'Application roles', exact: true }).click();
  await expect(roles.getByRole('button', { name: 'app-reviewer-updated', exact: true })).toBeVisible();
  await roles.getByText('All types', { exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Custom', exact: true }).click();
  await expect(roles.getByRole('button', { name: 'Super Admin', exact: true })).toHaveCount(0);
  await expect(roles.getByRole('button', { name: 'app-reviewer-updated', exact: true })).toBeVisible();
  expect(workspaceWrites).toBe(0);
});
