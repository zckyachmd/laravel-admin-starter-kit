import { expect, test } from '../cross-app-test';

test('the user drawer opens the authorized role picker for the same account, without opening an editor', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable browser fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/users?lang=en&q=Browser+Fixture+Member');
  await page.getByRole('button', { name: 'Actions for Browser Fixture Member' }).click();
  await page.getByRole('menuitem', { name: 'Manage roles' }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === '/roles/assignments' && url.searchParams.get('lang') === 'en'
    && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(url.searchParams.get('user') ?? ''),
  );
  await expect(page.getByRole('button', { name: 'Manage access · Browser Fixture Member', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Manage access · Browser Fixture Admin/ })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const rolesUrl = page.url();

  await page.goBack();
  await expect(page).toHaveURL(/q=Browser\+Fixture\+Member/);
  await page.getByRole('button', { name: 'Actions for Browser Fixture Member' }).click();
  await page.getByRole('menuitem', { name: 'View details' }).click();
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await drawer.getByRole('link', { name: 'Manage roles', exact: true }).click();
  await expect(page).toHaveURL(rolesUrl);
  await expect(page.getByRole('button', { name: 'Manage access · Browser Fixture Member', exact: true })).toBeVisible();

});
