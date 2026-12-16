import { expect, test } from '@playwright/test';

test.use({ locale: 'id-ID', timezoneId: 'Asia/Jakarta' });

test('shows the daily dashboard across local midnight at desktop and mobile widths', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('This test requires the disposable cross-app fixture');
  await page.clock.install({ time: new Date('2026-12-15T16:59:00Z') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?lang=id');
  await page.getByLabel('Alamat email atau nama pengguna').fill('browser-fixture@example.test');
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dasbor' })).toBeVisible();
  const hero = page.locator('.dashboard-hero');
  await expect(hero.getByRole('heading', { name: 'Selamat malam, Browser.' })).toBeVisible();
  await expect(hero.locator('.dashboard-clock-reading time')).toHaveText('23.59');
  await expect(hero.locator('.dashboard-clock-date')).toHaveAttribute('datetime', '2026-12-15');
  await expect(hero.getByText('Ruang untuk berpikir jernih dan bekerja bersama.')).toBeVisible();

  await page.clock.fastForward(60_000);
  await expect(hero.locator('.dashboard-clock-reading time')).toHaveText('00.00');
  await expect(hero.locator('.dashboard-clock-date')).toHaveAttribute('datetime', '2026-12-16');
  await expect(hero.getByText('Pekerjaan yang rapi membantu orang berikutnya.')).toBeVisible();

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(hero.locator('.dashboard-hero-clock')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const profile = page.getByRole('link', { name: 'Profil Informasi pribadi' });
  await expect(profile).toHaveAttribute('href', '/account?lang=id#account-profile');
  await profile.click();
  await expect(page.locator('#account-profile')).toContainText('Identitas akun');
});

test('saved time zone changes workspace displays without changing UTC event timestamps', async ({ page, context }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('This test requires the disposable cross-app fixture');
  const timestamp = '2026-12-16T02:00:00Z';
  await page.clock.install({ time: new Date(timestamp) });
  await page.route('**/api/v1/notifications', (route) => route.fulfill({ json: {
    data: [{ id: 'timezone-fixture', type: 'portal_access_request_submitted', created_at: timestamp, read_at: null }],
    meta: { unread_count: 1 },
  } }));
  await page.goto('/login?lang=id');
  await page.getByLabel('Alamat email atau nama pengguna').fill('browser-fixture@example.test');
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  const clock = page.locator('.dashboard-clock-reading time');
  await expect(clock).toHaveText('09.00');
  await expect(clock).toHaveAttribute('datetime', /^2026-12-16T02:00:/);

  // Exercise the real preferences endpoint in the disposable fixture before
  // the final preference UI ships. Browser timezone remains Asia/Jakarta.
  expect((await page.request.get('/api/v1/auth/csrf')).status()).toBe(204);
  const cookie = (await context.cookies()).find(({ name }) => name === 'XSRF-TOKEN');
  if (!cookie) throw Error('Missing disposable fixture CSRF cookie.');
  const saved = await page.request.put('/api/v1/account/preferences', {
    headers: { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(cookie.value) },
    data: { locale: 'id', theme: 'system', timezone: 'UTC' },
  });
  expect(saved.status()).toBe(200);
  expect((await saved.json()).data.timezone).toBe('UTC');

  await page.reload();
  await expect(clock).toHaveText('02.00');
  await expect(clock).toHaveAttribute('datetime', /^2026-12-16T02:00:/);
  await page.getByRole('button', { name: 'Notifikasi', exact: true }).click();
  const inbox = page.getByRole('group', { name: 'Notifikasi', exact: true });
  const eventTime = inbox.locator('time');
  await expect(eventTime).toContainText('02.00');
  await expect(eventTime).toHaveAttribute('datetime', timestamp);
});
