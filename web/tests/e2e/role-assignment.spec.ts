import { expect, test } from '../cross-app-test';

test('assigning a custom role persists without opening the portal for a member', async ({ page, browser, baseURL }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password || !baseURL) throw new Error('Start with npm run test:e2e.');

  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/roles');

  const roles = page.getByRole('region', { name: 'Role definitions' });
  await roles.getByRole('button', { name: 'Add custom role' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Role name').fill('assignment-reviewer');
  await dialog.getByRole('checkbox', { name: 'View users', exact: true }).check();
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByText('Assignments and baseline access', { exact: true }).click();
  const manage = page.getByRole('button', { name: 'Manage access · Browser Fixture Member', exact: true });
  await manage.click();
  dialog = page.getByRole('dialog', { name: 'Manage access: Browser Fixture Member' });
  await expect(dialog).toContainText('Access scope: Application');
  await expect(dialog).toContainText('does not give this member access to the Portal');
  await dialog.getByRole('button', { name: 'Assign: assignment-reviewer', exact: true }).click();
  await dialog.getByLabel('Confirm your current password').fill(password);
  let writes = 0;
  let failRefresh = true;
  await page.route('**/api/v1/users/*/custom-roles**', async (route) => {
    if (route.request().method() === 'PUT') writes++;
    if (writes === 1 && failRefresh && route.request().method() === 'GET') {
      failRefresh = false;
      await route.fulfill({ status: 503, json: { message: 'Read temporarily unavailable' } });
      return;
    }
    await route.continue();
  });
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('The change was saved');
  await expect(dialog.getByRole('button', { name: 'Assign', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Reload roles', exact: true }).click();
  await expect(dialog.getByText('Assigned', { exact: true })).toBeVisible();
  expect(writes).toBe(1);

  const memberContext = await browser.newContext({ baseURL });
  try {
    const member = await memberContext.newPage();
    await member.goto('/login');
    await member.getByLabel('Email address or username').fill('browser-member@example.test');
    await member.getByLabel('Password', { exact: true }).fill(password);
    const denied = member.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/session');
    await member.getByRole('button', { name: 'Sign in', exact: true }).click();
    expect((await denied).status()).toBe(403);
    await expect(member).toHaveURL(/\/login$/);
    await member.reload();
    await member.getByRole('button', { name: 'Sign out', exact: true }).click();
    await member.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await member.getByLabel('Password', { exact: true }).fill(password);
    await member.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(member).toHaveURL(/\/dashboard$/);
  } finally {
    await memberContext.close();
  }

  await page.reload();
  await page.getByText('Assignments and baseline access', { exact: true }).click();
  await manage.click();
  await expect(dialog.getByText('Assigned', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Remove: assignment-reviewer', exact: true }).click();
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Assign: assignment-reviewer', exact: true })).toBeVisible();
});

test('directory hides manage access for a roleless user without assignment permission', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.route('**/api/v1/users?*', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    await route.fulfill({ response, json: {
      ...json,
      data: json.data.map((user: { id: string; name: string }) => user.name === 'Browser Fixture Member'
        ? { ...user, platform_role: null } : user),
      meta: { ...json.meta, custom_role_assignment_available: false },
    } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/users?lang=en');
  const member = page.getByRole('row', { name: /Browser Fixture Member/ });
  await expect(member).toContainText('User');
  await expect(member.getByRole('button', { name: /Manage access/ })).toHaveCount(0);
});

test('a resumed tab reads the new session after switching accounts', async ({ page, context }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  const signIn = async (tab: typeof page, email: string) => {
    await tab.getByLabel('Email address or username').fill(email);
    await tab.getByLabel('Password', { exact: true }).fill(password);
    await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(tab).toHaveURL(/\/dashboard$/);
  };

  await page.goto('/login');
  await signIn(page, 'browser-fixture@example.test');

  const otherTab = await context.newPage();
  await otherTab.goto('/login');
  await expect(otherTab).toHaveURL(/\/dashboard$/);
  const before = await otherTab.request.get('/api/v1/auth/session');
  const original = (await before.json()).data;
  const csrf = await otherTab.request.get('/api/v1/auth/csrf');
  expect(csrf.status()).toBe(204);
  const cookie = (await context.cookies()).find(({ name }) => name === 'XSRF-TOKEN');
  if (!cookie) throw new Error('Missing fixture CSRF cookie.');
  const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(cookie.value) };
  expect((await otherTab.request.post('/api/v1/auth/logout', { headers: { ...headers, 'X-Expected-Account': String(original.id) } })).status()).toBe(204);
  await otherTab.goto('/login');
  await signIn(otherTab, 'second-browser-fixture@example.test');

  const current = (await (await otherTab.request.get('/api/v1/auth/session')).json()).data;
  expect(current.id).not.toBe(original.id);
  const freshCookie = (await context.cookies()).find(({ name }) => name === 'XSRF-TOKEN');
  if (!freshCookie) throw new Error('Missing fixture CSRF cookie after sign-in.');
  const stale = await otherTab.request.patch('/api/v1/account/profile', {
    headers: { ...headers, 'X-XSRF-TOKEN': decodeURIComponent(freshCookie.value), 'X-Expected-Account': String(original.id) },
    data: { name: 'Should not be stored' },
  });
  expect(stale.status()).toBe(409);
  await page.bringToFront();
  // A synthetic focus event also makes this deterministic in headless Chrome.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { level: 2, name: /, Second[.]$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByText('Second Browser Admin', { exact: true })).toBeVisible();
  await expect(page.getByText('Should not be stored', { exact: false })).toHaveCount(0);
});
