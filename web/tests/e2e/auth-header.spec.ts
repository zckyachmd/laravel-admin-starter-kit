import { expect, test } from '@playwright/test';

test('the compact language disclosure works by keyboard without remounting sign-in', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('fixture-user');
  const trigger = page.getByRole('button', { name: 'Language: English' });
  await expect(trigger).toHaveText('');
  await expect(trigger.locator('svg')).toHaveCount(1);

  await trigger.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const english = page.getByRole('button', { name: 'English', exact: true });
  await expect(english).toBeFocused();
  await english.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await trigger.press('Enter');
  await english.press('ArrowDown');
  const indonesian = page.getByRole('button', { name: 'Bahasa Indonesia', exact: true });
  await expect(indonesian).toBeFocused();
  await indonesian.press('Enter');
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  await expect(page.getByRole('button', { name: 'Bahasa: Bahasa Indonesia' })).toBeFocused();
  await expect(page.getByLabel('Alamat email atau nama pengguna')).toHaveValue('fixture-user');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  const theme = page.getByRole('button', { name: /^Gunakan tema/ });
  await theme.click();
  await expect(theme).toHaveAttribute('data-auth-theme', /light|dark/);
  await expect(page.getByRole('button', { name: 'Bahasa: Bahasa Indonesia' })).toHaveAttribute('aria-expanded', 'false');
});

test('reset language changes keep hidden recovery context in memory, not navigation URLs', async ({ page }) => {
  await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
    json: { data: { portal_prefix: '', password_recovery: 'email', passkey_sign_in: false } },
  }));
  await page.route('**/api/v1/auth/reset-password', (route) => route.fulfill({ status: 204 }));

  const email = 'fixture@example.test';
  const token = 'synthetic-recovery-fixture';
  await page.goto(`/reset-password#email=${encodeURIComponent(email)}&token=${token}`);
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel('New password', { exact: true }).fill('synthetic-test-password');
  await page.getByRole('button', { name: 'Language: English' }).click();
  await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
  await expect(page).toHaveURL(/\/reset-password\?lang=id$/);
  await expect(page.getByLabel('Kata sandi baru', { exact: true })).toHaveValue('synthetic-test-password');
  await page.getByLabel('Konfirmasi kata sandi baru', { exact: true }).fill('synthetic-test-password');
  const submission = page.waitForRequest('**/api/v1/auth/reset-password');
  await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
  expect((await submission).postDataJSON()).toMatchObject({ email, token });
  await expect(page.locator('.auth-recovery-result-heading').getByRole('heading', { name: 'Kata sandi diperbarui' })).toBeVisible();
  await expect(page.locator('.auth-body .ui-alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kembali ke halaman masuk' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Kembali ke halaman masuk' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Gunakan email lain' })).toHaveCount(0);
  if (process.env.AUTH_CAPTURE_DIR) await page.screenshot({ path: `${process.env.AUTH_CAPTURE_DIR}/recovery-reset-id-desktop.png` });
});

test('auth controls share geometry, and contact appears only in the full page footer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=en');
  const header = page.getByRole('banner');
  const language = header.getByRole('button', { name: 'Language: English' });
  const appearance = header.locator('.auth-theme');
  for (const control of [language, appearance]) {
    await expect(control).toHaveCSS('width', '44px');
    await expect(control).toHaveCSS('height', '44px');
    await expect(control).toHaveCSS('border-top-width', '1px');
    await expect(control).toHaveCSS('border-top-left-radius', '10px');
  }
  const footer = page.getByRole('contentinfo');
  const contact = footer.getByRole('link', { name: 'Contact admin' });
  await expect(footer).toHaveCSS('width', '390px');
  await expect(footer).toHaveCSS('height', '45px');
  await expect(footer).toContainText('©');
  await expect(page.getByRole('main').getByRole('link', { name: 'Contact admin' })).toHaveCount(0);
  if (process.env.VITE_SUPPORT_EMAIL) {
    await expect(contact).toHaveAttribute('href', `mailto:${process.env.VITE_SUPPORT_EMAIL}`);
    await expect(contact).toHaveCSS('height', '44px');
    const box = (await contact.boundingBox())!;
    expect(box.x).toBeGreaterThan(195);
  } else await expect(contact).toHaveCount(0);
  if (process.env.AUTH_CAPTURE_DIR) await page.screenshot({ path: `${process.env.AUTH_CAPTURE_DIR}/login-en-390.png` });
  await page.addStyleTag({ content: ':root { --portal-safe-bottom: 34px; }' });
  const safeFooter = (await footer.boundingBox())!;
  expect(safeFooter.height).toBe(45);
  expect(safeFooter.y + safeFooter.height).toBe(844 - 34);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=id');
  await expect(footer).toHaveCSS('height', '36px');
  const localizedContact = footer.getByRole('link', { name: 'Hubungi admin' });
  if (process.env.VITE_SUPPORT_EMAIL) await expect(localizedContact).toBeVisible();
  else await expect(localizedContact).toHaveCount(0);
});
