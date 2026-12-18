import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

async function seedWorkspace(page: Page) {
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(7), name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.addInitScript(() => {
    let online = true;
    Object.defineProperty(window.navigator, 'onLine', { get: () => online });
    window.addEventListener('fixture-offline', () => {
      online = false;
      window.dispatchEvent(new Event('offline'));
    });
    window.addEventListener('fixture-online', () => {
      online = true;
      window.dispatchEvent(new Event('online'));
    });
  });
}

function directory(name: string) {
  return { data: [{ id: fixtureId(42), name, email: 'row@example.test', is_admin: false, is_disabled: false, teams: [] }],
    meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, prev_cursor: null } };
}

function restore(page: Page) {
  return page.evaluate(() => new Promise<void>((resolve) => {
    window.addEventListener('health:connection-restored', () => resolve(), { once: true });
    window.dispatchEvent(new Event('fixture-offline'));
    window.dispatchEvent(new Event('fixture-online'));
    window.dispatchEvent(new Event('online'));
  }));
}

test('recovery refreshes only the settled active directory view without presence', async ({ page }) => {
  await seedWorkspace(page);
  const queries: Array<string | null> = [];
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    const search = new URL(route.request().url()).searchParams.get('q');
    queries.push(search);
    return route.fulfill({ json: directory(!search ? 'Other cached view' : queries.length === 2 ? 'Old active row' : 'Updated active row') });
  });
  await page.goto('/users?lang=en');
  await expect(page.getByText('Other cached view')).toBeVisible();
  const search = page.getByRole('textbox', { name: 'Search by name or email' });
  await search.fill('active query');
  await search.press('Enter');
  await expect(page.getByText('Old active row')).toBeVisible();

  await restore(page);
  await expect(page.getByText('Updated active row')).toBeVisible();
  expect(queries).toEqual([null, 'active query', 'active query']);
});

test('a confirmed recovery never replays a rate-limited directory request', async ({ page }) => {
  await seedWorkspace(page);
  let requests = 0;
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    requests++;
    return route.fulfill({ status: 429, headers: { 'Retry-After': '60' }, json: { message: 'Too many attempts.' } });
  });
  await page.goto('/users?lang=en');
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  await restore(page);
  await expect(page.getByRole('button', { name: 'Wait to retry' })).toBeDisabled();
  expect(requests).toBe(1);
});

test('a confirmed recovery reconciles a temporary API failure rather than leaving the failed directory', async ({ page }) => {
  await seedWorkspace(page);
  let reads = 0;
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
    ++reads;
    return reads === 1 ? route.fulfill({ status: 503 }) : route.fulfill({ json: directory('Recovered row') });
  });
  await page.goto('/users?lang=en');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(reads).toBe(1);
  await restore(page);
  await expect(page.getByText('Recovered row')).toBeVisible();
  expect(reads).toBe(2);
});
