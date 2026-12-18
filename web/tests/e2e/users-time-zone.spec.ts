import { expect, test } from '../cross-app-test';

test.use({ timezoneId: 'Pacific/Honolulu', locale: 'en-US' });

test('user directory dates use account preference after the application fallback crosses midnight', async ({ page }) => {
  const instant = '2026-12-16T18:30:00Z';
  let timezone: string | null = null;
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({ json: { data: {
    app_name: 'Starter Kit', portal_prefix: '', password_recovery: 'off', passkey_sign_in: false, display_timezone: 'Asia/Jakarta',
  } } }));
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: '019b0000-0000-7000-8000-000000000007', name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light', timezone } },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [{ id: '019b0000-0000-7000-8000-00000000002a', name: 'Fixture Person', email: 'fixture@example.test', is_admin: false, is_disabled: false,
      last_login_at: instant, created_at: instant }],
    meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null },
  } }));
  await page.goto('/users?lang=en&columns=status,last_login_at,created_at');
  const table = page.getByRole('table', { name: 'User Directory' });
  const created = table.locator('[data-column=created_at] time');
  const lastLogin = table.locator('[data-column=last_login_at] time');
  await expect(created.locator('span[aria-hidden]')).toHaveText('Dec 17, 2026');
  await expect(lastLogin).toHaveAttribute('title', /Dec 17, 2026.*1:30.*GMT\+7/);
  await expect(created).toHaveAttribute('datetime', '2026-12-16T18:30:00.000Z');

  timezone = 'America/Los_Angeles';
  await page.reload();
  await expect(created.locator('span[aria-hidden]')).toHaveText('Dec 16, 2026');
  await expect(lastLogin).toHaveAttribute('title', /Dec 16, 2026.*10:30.*PST/);
  await expect(created).toHaveAttribute('datetime', '2026-12-16T18:30:00.000Z');
});
