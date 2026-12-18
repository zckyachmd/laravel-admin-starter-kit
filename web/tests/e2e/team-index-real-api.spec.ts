import { expect, test } from '../cross-app-test';

test.use({ teamWorkspaceFixture: true });

test('creates a team from the real index and opens its existing roster', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\?.*)?$/);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Teams', exact: true }).click();

  const table = page.getByRole('table', { name: 'Teams' });
  const createdTeam = 'Portal Fixture Quality';
  const create = page.locator('[data-slot="page-heading-actions"]').getByRole('button', { name: 'Create team' });
  await expect(table.getByRole('link', { name: /Other Fixture Team/ })).toBeVisible();
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create team' });
  await dialog.getByLabel('Team name').fill(createdTeam);
  await dialog.getByLabel('Description (optional)').fill('Synthetic QA team description');
  const request = page.waitForResponse((response) => response.request().method() === 'POST'
    && new URL(response.url()).pathname === '/api/v1/teams');
  await dialog.getByRole('button', { name: 'Create team' }).click();
  expect((await request).status()).toBe(201);
  await expect(dialog).toHaveCount(0);
  const row = table.getByRole('row').filter({ hasText: createdTeam });
  await expect(row).toContainText('Browser Fixture Admin');
  await expect(row.getByRole('cell', { name: '1', exact: true })).toBeVisible();
  await table.locator('th[data-column=owner]').getByRole('button').click();
  await expect(page).toHaveURL((url) => url.searchParams.get('sort') === 'owner_asc');
  await expect(table.locator('tbody tr').first()).toContainText(createdTeam);
  await page.reload();
  await expect(table.locator('th[data-column=owner]')).toHaveAttribute('aria-sort', 'ascending');
  await expect(row.getByRole('link', { name: new RegExp(createdTeam) })).toBeVisible();
  const links = page.getByRole('link', { name: new RegExp(createdTeam) });
  const explicit = await links.getAttribute('href');
  const writes: string[] = [];
  page.on('request', (request) => { if (request.method() === 'PUT' && new URL(request.url()).pathname === '/api/v1/auth/team') writes.push(request.url()); });
  await row.getByRole('cell', { name: '1', exact: true }).click();
  await expect(page).toHaveURL((url) => Boolean(explicit) && url.pathname === new URL(explicit ?? '/', url.origin).pathname);
  await page.reload();
  expect(writes).toHaveLength(0);
  await expect(page.getByRole('heading', { name: 'Portal Fixture Quality', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Members', level: 2, exact: true })).toBeVisible();
});
