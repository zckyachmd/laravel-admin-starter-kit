import { expect, test } from '@playwright/test';

test('switching teams keeps the session and fetches only the explicit new team directory', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const teams = [{ id: 11, name: 'Design' }, { id: 12, name: 'Support' }];
  let switchRequests = 0;
  const directoryRequests: string[] = [];

  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    return route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, active_team_id: 11, active_team_name: 'Design', teams,
    } } });
  });
  await page.route('**/api/v1/auth/team', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ team_id: 12 });
    expect(route.request().headers()['x-xsrf-token']).toBeTruthy();
    switchRequests++;
    return route.fulfill({ json: { data: { active_team_id: 12, active_team_name: 'Support' } } });
  });
  await page.route(/\/api\/v1\/teams\/\d+\/users\?/, (route) => {
    const isDesign = new URL(route.request().url()).pathname.includes('/11/');
    directoryRequests.push(isDesign ? 'Design' : 'Support');
    return route.fulfill({ json: { data: [{ id: isDesign ? 22 : 23,
      name: isDesign ? 'Design Fixture' : 'Support Fixture',
      email: isDesign ? 'design@example.test' : 'support@example.test',
    }], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1 } } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\?.*)?$/);
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('button', { name: 'Users' }).click();
  await nav.getByRole('link', { name: 'User Directory' }).click();
  await expect(page.getByText('Design Fixture', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Switch team: Design' }).click();
  await page.getByRole('dialog', { name: 'Switch team' }).getByRole('button', { name: 'Support', exact: true }).click();
  await expect(page.getByText('Support Fixture', { exact: true })).toBeVisible();
  await expect(page.getByText('Design Fixture', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Switch team: Support' })).toBeVisible();
  expect(directoryRequests).toEqual(['Design', 'Support']);
  expect(switchRequests).toBe(1);
});
