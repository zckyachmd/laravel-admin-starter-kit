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
  await roles.getByRole('button', { name: 'Add custom role' }).click();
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
});
