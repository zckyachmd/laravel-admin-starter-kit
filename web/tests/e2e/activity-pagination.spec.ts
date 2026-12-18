import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

test('older activity loads only on request, continues past empty batches and resets on filter change', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Use the disposable cross-app fixture.');
  const requests: string[] = [];
  await page.route((url) => url.pathname === '/api/v1/activity', async (route) => {
    const url = new URL(route.request().url());
    const kind = url.searchParams.get('kind');
    const cursor = url.searchParams.get('cursor');
    requests.push([kind, cursor].join(':'));
    const row = { actor_id: fixtureId(10), event: 'user_directory_exported', occurred_at: '2026-12-16T01:00:00Z' };
    if (kind === 'visits') await route.fulfill({ json: { data: [], has_more: false } });
    else if (!cursor) await route.fulfill({ json: { data: [{ ...row, actor_name: 'Recent actor' }], has_more: true, next_cursor: 'next' } });
    else if (cursor === 'next') await route.fulfill({ json: { data: [], has_more: true, next_cursor: 'after-empty' } });
    else await route.fulfill({ json: { data: [{ ...row, actor_name: 'Older actor' }], has_more: false } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/activity?lang=en');

  await expect(page.getByText('Recent actor', { exact: true })).toBeVisible();
  expect(requests).toEqual(['all:']);
  const more = page.getByRole('button', { name: 'Load more', exact: true });
  await more.click();
  await expect.poll(() => requests).toEqual(['all:', 'all:next']);
  await expect(more).toBeEnabled();
  await more.click();
  await expect(page.getByText('Older actor', { exact: true })).toBeVisible();
  await expect(page.getByText('Recent actor', { exact: true })).toBeVisible();
  await expect(more).toHaveCount(0);
  expect(requests).toEqual(['all:', 'all:next', 'all:after-empty']);

  await page.getByRole('button', { name: 'Visits', exact: true }).click();
  await expect(page.getByText('No module visits recorded yet.')).toBeVisible();
  await expect(page.getByText('Older actor', { exact: true })).toHaveCount(0);
  expect(requests).toEqual(['all:', 'all:next', 'all:after-empty', 'visits:']);
});
