import { expect, test } from '@playwright/test';

test('mobile login toggles password and theme without losing the form or submitting', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/portal/login?lang=id');
  const password = page.getByLabel('Kata sandi', { exact: true });
  await expect(password).toHaveAttribute('type', 'password');
  await password.fill('fixture-password-only');
  await page.getByRole('button', { name: 'Tampilkan kata sandi', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Sembunyikan kata sandi', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('fixture-password-only');

  const theme = page.getByRole('button', { name: /^Gunakan tema/ });
  await theme.click();
  await expect(theme).toHaveAttribute('data-auth-theme', /light|dark/);
  await expect(password).toHaveValue('fixture-password-only');
  await expect(page).toHaveURL(/\/portal\/login\?lang=id$/);
  await expect(page.getByRole('checkbox', { name: /Ingat saya/ })).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});



for (const remember of [false, true]) {
  test(`remember session is ${remember ? 'persistent' : 'session-only'} without issuing a recaller`, async ({ page }) => {
    const fixturePassword = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!fixturePassword) throw new Error('Start with npm run test:e2e.');
    await page.goto('/portal/login?lang=id');
    const control = page.getByRole('checkbox', { name: /Ingat saya/ });
    await expect(control).not.toBeChecked();
    if (remember) await control.check();
    await page.getByLabel('Alamat email atau nama pengguna').fill('browser-fixture@example.test');
    await page.getByLabel('Kata sandi', { exact: true }).fill(fixturePassword);
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await expect(page).toHaveURL(/\/portal\/dashboard/);
    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name.endsWith('-session'));
    expect(session?.httpOnly).toBe(true);
    expect(cookies.some((cookie) => cookie.name.startsWith('remember_'))).toBe(false);
    if (remember) expect(session?.expires).toBeGreaterThan(Date.now() / 1000);
    else expect(session?.expires).toBe(-1);
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    await expect(page).toHaveURL(/\/portal\/login/);
    await page.goto('/portal/dashboard?lang=id');
    await expect(page).toHaveURL(/\/portal\/login/);
  });
}
