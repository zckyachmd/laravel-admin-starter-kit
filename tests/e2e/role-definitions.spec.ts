import { expect, test } from '@playwright/test';

test('admin creates and edits a custom role, but system roles are read only', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/portal/users');
  await page.getByLabel('Email address').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/dashboard$/);

  await page.goto('/portal/users');
  await page.getByRole('button', { name: 'Role access', exact: true }).click();

  const roles = page.getByRole('region', { name: 'Role definitions' });
  await expect(roles.getByText('System role · read only', { exact: true })).toHaveCount(2);
  await expect(roles.getByRole('button', { name: 'Edit: admin', exact: true })).toHaveCount(0);
  await expect(roles.getByRole('button', { name: 'Edit: member', exact: true })).toHaveCount(0);

  await roles.getByRole('button', { name: 'Add custom role' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await modal.getByLabel('Role name').fill('reviewer');
  await modal.getByRole('checkbox', { name: 'users.read', exact: true }).check();
  await modal.getByLabel('Confirm your current password').fill(password);
  await modal.getByRole('button', { name: 'Save role' }).click();
  await expect(modal).toHaveCount(0);
  await expect(roles.getByRole('status')).toHaveText('Role saved.');

  await roles.getByRole('button', { name: 'Edit: reviewer', exact: true }).click();
  await expect(modal.getByLabel('Role name')).toHaveValue('reviewer');
  await expect(modal.getByRole('checkbox', { name: 'users.read', exact: true })).toBeChecked();
  await expect(modal.getByLabel('Confirm your current password')).toBeEmpty();
  await modal.getByLabel('Role name').fill('review-team');
  await modal.getByRole('checkbox', { name: 'access.read', exact: true }).check();
  await modal.getByLabel('Confirm your current password').fill(password);
  await modal.getByRole('button', { name: 'Save role' }).click();
  await expect(modal).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Role access', exact: true }).click();
  const customRole = roles.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Edit: review-team', exact: true }) });
  await expect(customRole).toContainText('access.read, users.read');
  await expect(roles.getByRole('button', { name: 'Edit: reviewer', exact: true })).toHaveCount(0);
});
