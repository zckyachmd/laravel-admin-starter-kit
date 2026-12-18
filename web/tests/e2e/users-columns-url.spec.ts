import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';
const person = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false };

test('selected directory columns survive refresh, history, filters and drawer close', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  let lists = 0;
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    lists++;
    expect(new URL(route.request().url()).searchParams.has('columns')).toBe(false);
    return route.fulfill({ json: { data: [person], meta: { current_page: 1, last_page: 1, per_page: 25,
      total: 1, next_cursor: null, stats: { total: 1, active: 1, disabled: 0, requires_setup: 0 } } } });
  });
  await page.route(`**/api/v1/users/${fixtureId(42)}`, (route) => route.fulfill({ json: { data: person } }));

  await page.goto(prefix + '/users?lang=en');
  const columnButton = page.getByRole('button', { name: 'Table columns' });
  const table = page.getByRole('table', { name: 'User Directory' });
  await expect(table.getByRole('columnheader', { name: 'Status' })).toBeVisible();
  expect(lists).toBe(1);
  await columnButton.click();
  const choices = page.getByRole('menu', { name: 'Table columns' });
  await choices.getByRole('menuitemcheckbox', { name: 'Status', exact: true }).click();
  await expect(table.getByRole('columnheader', { name: 'Status' })).toHaveCount(0);
  await choices.getByRole('menuitemcheckbox', { name: 'Last login', exact: true }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get('columns') === 'role,teams,security,last_login_at');
  await page.keyboard.press('Escape');
  expect(lists).toBe(1);

  await page.reload();
  await expect(table.getByRole('columnheader', { name: 'Last login' })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'Status' })).toHaveCount(0);
  await page.goBack();
  await expect(table.getByRole('columnheader', { name: 'Last login' })).toHaveCount(0);
  await page.goBack();
  await expect(table.getByRole('columnheader', { name: 'Status' })).toBeVisible();
  await page.goForward();
  await page.goForward();
  await expect(table.getByRole('columnheader', { name: 'Last login' })).toBeVisible();

  await page.getByRole('button', { name: 'Roles', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'User', exact: true }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get('role') === 'user' && url.searchParams.has('columns'));
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has('role') && url.searchParams.has('columns'));
  await page.getByRole('button', { name: 'Actions for Nara Lestari' }).click();
  await page.getByRole('menuitem', { name: 'View details', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'User details' })).toBeVisible();
  await page.getByRole('button', { name: 'Close user details' }).click();
  await expect(page).toHaveURL((url) => url.pathname === prefix + '/users' && url.searchParams.get('columns') === 'role,teams,security,last_login_at');

  // A shared URL can explicitly hide every optional column without falling back to defaults.
  await page.goto(prefix + '/users?columns=&lang=en');
  await expect(table.getByRole('columnheader')).toHaveText(['Name', 'Actions']);
  await columnButton.click();
  await expect(choices.getByRole('menuitemcheckbox', { checked: false })).toHaveCount(6);
});
