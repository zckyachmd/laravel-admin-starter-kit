import { expect, test } from '@playwright/test';

test('assigning a custom role persists without opening the portal for a member', async ({ page, browser, baseURL }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password || !baseURL) throw new Error('Start with npm run test:e2e.');

  await page.goto('/portal/login');
  await page.getByLabel('Email address').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/dashboard$/);
  await page.goto('/portal/users');
  await page.getByRole('button', { name: 'Role access', exact: true }).click();

  const roles = page.getByRole('region', { name: 'Role definitions' });
  await roles.getByRole('button', { name: 'Add custom role' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Role name').fill('assignment-reviewer');
  await dialog.getByRole('checkbox', { name: 'users.read', exact: true }).check();
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);

  const manage = page.getByRole('button', { name: 'Custom role · Browser Fixture Member', exact: true });
  await manage.click();
  dialog = page.getByRole('dialog', { name: 'Custom role: Browser Fixture Member' });
  await expect(dialog).toContainText('does not give this member access to the admin portal');
  await dialog.getByRole('button', { name: 'Assign: assignment-reviewer', exact: true }).click();
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(dialog.getByText('Assigned', { exact: true })).toBeVisible();

  const memberContext = await browser.newContext({ baseURL });
  try {
    const member = await memberContext.newPage();
    await member.goto('/portal/login');
    await member.getByLabel('Email address').fill('browser-member@example.test');
    await member.getByLabel('Password', { exact: true }).fill(password);
    const denied = member.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/session');
    await member.getByRole('button', { name: 'Sign in', exact: true }).click();
    expect((await denied).status()).toBe(403);
    await expect(member).toHaveURL(/\/portal\/login$/);
  } finally {
    await memberContext.close();
  }

  await page.reload();
  await manage.click();
  await expect(dialog.getByText('Assigned', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Remove: assignment-reviewer', exact: true }).click();
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Assign: assignment-reviewer', exact: true })).toBeVisible();
});
