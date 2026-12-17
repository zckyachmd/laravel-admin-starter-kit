import { expect, test } from '../cross-app-test';

test('admin reviews settings, respects the deployment ceiling, and verifies saved state after reload', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Instance Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Instance Settings', exact: true })).toBeVisible();

  const roles = page.getByRole('switch', { name: 'Custom role definitions', exact: true });
  const assignments = page.getByRole('switch', { name: 'Custom role assignments', exact: true });
  await expect(roles).toBeChecked();
  await expect(assignments).toBeChecked();
  // This Teams fixture does not enable team invitations at deployment.
  await expect(page.getByRole('switch', { name: 'Team invitations', exact: true })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Member invitations', exact: true })).toHaveCount(0);

  async function save() {
    await page.getByRole('button', { name: 'Review changes' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm settings changes' });
    const passwordInput = dialog.getByLabel('Confirm your current password');
    await expect(passwordInput).toBeEmpty();
    await passwordInput.fill(password!);
    await dialog.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Settings saved.')).toBeVisible();
  }

  await assignments.uncheck();
  await save();
  await page.reload();
  await expect(assignments).not.toBeChecked();
  await expect(roles).toBeChecked();
  await assignments.check();
  await save();
  await page.reload();
  await expect(assignments).toBeChecked();
});
