import { expect, test } from '@playwright/test';

const moduleLabels = {
  dashboard: ['Dashboard', 'Dasbor'],
  users: ['Users', 'Pengguna'],
  account: ['Account', 'Akun'],
  settings: ['Settings', 'Pengaturan'],
  diagnostics: ['Diagnostics', 'Diagnostik'],
  help: ['Help', 'Bantuan'],
} as const;

test('committed Portal modules persist one visit each, independent of locale, hash and the Activity page', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });

  const visitPath = '/api/v1/activity/visits';
  const visitRequests: unknown[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === visitPath) visitRequests.push(request.postDataJSON());
  });
  const waitForVisit = (module: keyof typeof moduleLabels) => page.waitForResponse((response) =>
    new URL(response.url()).pathname === visitPath && response.request().postDataJSON()?.module === module);

  await page.goto('/login?lang=en');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(visitRequests).toHaveLength(0);
  const dashboardVisit = waitForVisit('dashboard');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await dashboardVisit).status()).toBe(204);

  const command = page.getByRole('button', { name: 'Search commands', exact: true });
  const search = async (query: string) => {
    await command.click();
    const dialog = page.getByRole('dialog', { name: 'Search commands' });
    const input = dialog.getByRole('combobox');
    await input.fill(query);
    await input.press('Enter');
  };

  const usersVisit = waitForVisit('users');
  await search('User Directory');
  expect((await usersVisit).status()).toBe(204);
  await search('Role access');
  await expect(page).toHaveURL(/\/users\?lang=en#users-roles$/);
  await expect(page.locator('#users-roles')).toBeFocused();

  const accountMenu = page.getByRole('button', { name: 'Account menu', exact: true });
  const menu = page.getByRole('group', { name: 'Account menu', exact: true });
  const accountVisit = waitForVisit('account');
  await accountMenu.click();
  await menu.getByRole('link', { name: 'Security', exact: true }).click();
  expect((await accountVisit).status()).toBe(204);
  await accountMenu.click();
  await menu.getByRole('link', { name: 'Profile', exact: true }).click();
  await expect(page.locator('#account-profile')).toBeFocused();

  const settingsVisit = waitForVisit('settings');
  await page.getByRole('link', { name: 'Portal settings', exact: true }).click();
  expect((await settingsVisit).status()).toBe(204);

  const diagnosticsVisit = waitForVisit('diagnostics');
  await page.getByRole('link', { name: 'Diagnostics', exact: true }).click();
  expect((await diagnosticsVisit).status()).toBe(204);

  const helpVisit = waitForVisit('help');
  await accountMenu.click();
  await menu.getByRole('link', { name: 'Help', exact: true }).click();
  expect((await helpVisit).status()).toBe(204);

  // Change only the query through the router's history listener, without a document reload.
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.set('lang', 'id');
    history.replaceState(history.state, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  });
  await expect(page.getByRole('heading', { name: 'Bantuan', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Dasbor', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=id$/);

  await page.getByRole('link', { name: 'Aktivitas', exact: true }).click();
  await expect(page).toHaveURL(/\/activity\?lang=id$/);
  for (const locale of ['id', 'en'] as const) {
    if (locale === 'en') await page.goto('/activity?lang=en');
    const id = locale === 'id';
    const title = id ? 'Aktivitas' : 'Activity';
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    const table = page.getByRole('table', { name: title, exact: true });
    const visits = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: id ? 'Mengunjungi modul' : 'Visited a module', exact: true }) });
    await expect(visits).toHaveCount(6);
    for (const labels of Object.values(moduleLabels)) {
      await expect(visits.filter({ has: page.getByRole('cell', { name: labels[id ? 1 : 0], exact: true }) })).toHaveCount(1);
    }
  }
  expect(visitRequests).toEqual(Object.keys(moduleLabels).map((module) => ({ module })));
});
