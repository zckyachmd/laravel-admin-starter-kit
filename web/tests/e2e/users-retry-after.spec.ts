import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

test('directory 429 gates only the matching query and does not retry automatically', async ({ page }) => {
  await page.clock.install();
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  let baseReads = 0;
  let filteredReads = 0;
  const member = { id: fixtureId(42), name: 'Nara Lestari', email: 'nara@example.test', is_admin: false, is_disabled: false };
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get('q') === 'Nara') filteredReads++;
    else if (++baseReads === 1) return route.fulfill({ status: 429, headers: { 'Retry-After': '8' }, json: { message: 'Rate limit reached.' } });
    return route.fulfill({ json: {
      data: [member], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_export: false, next_cursor: null,
        stats: { total: 1, active: 1, disabled: 0 }, teams: [] },
    } });
  });
  await page.goto('/users?lang=en');
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  const search = page.getByRole('textbox', { name: 'Search by name or email' });
  await search.fill('Nara');
  await search.press('Enter');
  await expect(page.getByText(member.name)).toBeVisible();
  expect(filteredReads).toBe(1);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  expect(baseReads).toBe(1);
  await page.clock.fastForward(9_000);
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeEnabled();
  expect(baseReads).toBe(1);
  await retry.click();
  await expect(page.getByText(member.name)).toBeVisible();
  expect(baseReads).toBe(2);
});

test('a cursor 429 preserves existing users and re-enables only manual retry', async ({ page }) => {
  await page.clock.install();
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: fixtureId(i + 1), name: 'Synthetic person ' + (i + 1), email: 'fixture@example.test', is_admin: false, is_disabled: false,
  }));
  let tailReads = 0;
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const next = new URL(route.request().url()).searchParams.has('cursor');
    if (next && ++tailReads === 1) return route.fulfill({
      status: 429, headers: { 'Retry-After': '8' }, json: { message: 'Rate limit reached.' },
    });
    return route.fulfill({ json: {
      data: next ? [{ ...rows[0], id: fixtureId(88), name: 'Next result' }] : rows,
      meta: { current_page: 1, last_page: 2, per_page: 25, total: 26, can_export: false, next_cursor: next ? null : 'synthetic-cursor',
        stats: { total: 26, active: 26, disabled: 0 }, teams: [] },
    } });
  });
  await page.goto('/users?lang=en');
  const viewport = page.locator('.data-table-viewport');
  await expect(viewport.getByText('Synthetic person 1', { exact: true })).toBeVisible();
  await viewport.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  await expect(viewport.getByText('Synthetic person 1', { exact: true })).toBeAttached();
  await page.clock.fastForward(9_000);
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeEnabled();
  expect(tailReads).toBe(1);
  await retry.click();
  await expect(viewport.getByText('Next result')).toBeAttached();
  expect(tailReads).toBe(2);
});
