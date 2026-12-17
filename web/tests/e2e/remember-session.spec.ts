import { expect, test } from '../cross-app-test';

test('Ingat saya persists only an explicitly remembered database session', async ({ page, context, baseURL }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password || !baseURL) throw new Error('Start with npm run test:e2e.');

  await page.goto('/login?lang=id');
  const remember = page.getByRole('checkbox', { name: 'Ingat saya di perangkat ini' });
  const sessionCookie = async () => {
    const session = (await context.cookies(baseURL)).find((cookie) => cookie.httpOnly);
    if (!session) throw new Error('No HTTP-only fixture session cookie.');
    return session;
  };

  for (const rememberThisSession of [false, true]) {
    await expect(remember).toBeVisible();
    await expect(remember).not.toBeChecked();
    if (rememberThisSession) await remember.check();
    await page.getByLabel('Alamat email atau nama pengguna', { exact: true }).fill('browser-fixture@example.test');
    await page.getByLabel('Kata sandi', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const cookie = await sessionCookie();
    if (rememberThisSession) expect(cookie.expires).toBeGreaterThan(Date.now() / 1000);
    else expect(cookie.expires).toBe(-1);
    expect((await context.cookies(baseURL)).some(({ name }) => name.startsWith('remember_'))).toBe(false);

    await page.getByRole('button', { name: 'Menu akun', exact: true }).click();
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Keluar dari Portal?' }).getByRole('button', { name: 'Keluar', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    expect((await sessionCookie()).expires).toBe(-1);
  }
});
