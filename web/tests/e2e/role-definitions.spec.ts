import { expect, test } from '@playwright/test';

test('admin creates and edits a custom role, but system roles are read only', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/users');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto('/users');
  await page.getByRole('button', { name: 'Role access', exact: true }).click();

  const roles = page.getByRole('region', { name: 'Role definitions' });
  await expect(roles.getByText('System role · read only', { exact: true })).toHaveCount(1);
  await expect(roles.getByRole('button', { name: 'Edit: admin', exact: true })).toHaveCount(0);
  await expect(roles.getByText('member', { exact: true })).toHaveCount(0);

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

for (const wording of [
  { lang: 'en', identifier: 'Email address or username', password: 'Password', signIn: 'Sign in', roleAccess: 'Role access', details: 'Check whether the baseline Admin role can sign in and open the workspace.' },
  { lang: 'id', identifier: 'Alamat email atau nama pengguna', password: 'Kata sandi', signIn: 'Masuk', roleAccess: 'Akses peran', details: 'Lihat apakah peran dasar Admin dapat masuk dan membuka ruang kerja.' },
]) {
  test(`role access describes the baseline rather than all roles (${wording.lang})`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Start with npm run test:e2e.');

    await page.goto(`/login?lang=${wording.lang}`);
    await page.getByLabel(wording.identifier).fill('browser-fixture@example.test');
    await page.getByLabel(wording.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: wording.signIn, exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto(`/users?lang=${wording.lang}`);
    await page.getByRole('button', { name: wording.roleAccess, exact: true }).click();
    const overview = page.getByRole('region', { name: wording.roleAccess, exact: true });
    await expect(overview).toContainText(wording.details);
    await expect(overview.getByRole('rowheader', { name: 'Admin', exact: true })).toBeVisible();
  });
}
