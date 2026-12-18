import { expect, test } from '../cross-app-test';

test('challenge keeps six equal OTP slots and switches to a full-width recovery field', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/login', (request) => request.fulfill({
    status: 200, json: { two_factor: true, recovery_code_available: true },
  }));
  await page.route('**/api/v1/auth/two-factor-challenge', async (request) => {
    expect(request.request().postDataJSON()).toEqual({ code: '123456' });
    await request.fulfill({ status: 422, json: { message: 'Invalid code' } });
  });
  await page.route('**/api/v1/auth/two-factor-recovery', async (request) => {
    expect(request.request().postDataJSON()).toEqual({ recovery_code: 'aaaaaaaaaa-bbbbbbbbbb' });
    await request.fulfill({ status: 422, json: { message: 'Invalid recovery code' } });
  });

  await page.goto('/login?lang=id');
  await page.locator('[name="identifier"]').fill('synthetic@example.test');
  await page.locator('[name="password"]').fill('synthetic-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Verifikasi identitas' });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  const otp = page.getByLabel('Kode enam digit');
  const verify = page.getByRole('button', { name: 'Verifikasi', exact: true });
  await expect(otp).not.toBeFocused();
  await expect(otp).toHaveAttribute('autocomplete', 'one-time-code');
  const slots = otp.locator('+ [aria-hidden="true"] > span');
  await expect(slots).toHaveCount(6);
  expect(await otp.locator('+ [aria-hidden="true"]').evaluate((element) => {
    const slots = [...element.children].map((cell) => cell.getBoundingClientRect());
    const [first, second, third, fourth] = slots;
    return getComputedStyle(element, '::before').content === '"-"'
      && slots.length === 6 && first && second && third && fourth
      && third.y === fourth.y
      && fourth.left - third.right > second.left - first.right;
  })).toBe(true);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => {
      const widths = await slots.evaluateAll((elements) => elements.map((node) => node.getBoundingClientRect().width));
      const field = (await otp.boundingBox())!;
      const button = (await verify.boundingBox())!;
      return Math.max(...widths) - Math.min(...widths) < 1
        && Math.abs(field.width - button.width) <= 1 && field.height >= 52 && field.height <= 60;
    }).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const codeBox = await otp.boundingBox();

  // Simulate a browser extension filling the real field.
  await otp.click();
  await expect(otp).toBeFocused();
  await otp.focus();
  expect(await otp.evaluate((element) => {
    const active = element.parentElement?.querySelector('[data-current="true"]');
    const inactive = element.parentElement?.querySelector('[data-current="false"]');
    return Boolean(active && inactive
      && getComputedStyle(element).outlineStyle === 'none'
      && getComputedStyle(active).outlineStyle === 'solid'
      && getComputedStyle(active).outlineWidth === '2px'
      && getComputedStyle(inactive).outlineStyle === 'none'
      && getComputedStyle(active).backgroundColor !== getComputedStyle(inactive).backgroundColor);
  })).toBe(true);
  await otp.evaluate((element, code) => {
    const rect = element.getBoundingClientRect();
    if (getComputedStyle(element).opacity !== '1'
        || document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) !== element) {
      throw new Error('OTP field is hidden from the autofill provider');
    }
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, code);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, '123 456');
  await expect(otp).toHaveValue('123456');
  await page.emulateMedia({ colorScheme: 'dark' });
  await verify.click();
  const feedback = page.getByRole('alert');
  await expect(feedback).toHaveText('Kode tidak cocok. Masukkan kode terbaru.');
  await expect(feedback).toHaveCSS('color', 'rgb(255, 156, 168)');
  await expect(otp).toHaveAttribute('aria-invalid', 'true');
  await expect(otp).not.toBeFocused();
  const verifyY = (await verify.boundingBox())?.y;

  await page.getByRole('button', { name: 'Gunakan kode cadangan', exact: true }).click();
  const recovery = page.getByRole('textbox', { name: 'Kode cadangan', exact: true });
  await expect(recovery).toBeFocused();
  await expect(recovery).toBeEmpty();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await recovery.boundingBox()).toEqual(codeBox);
  expect((await verify.boundingBox())?.y).toEqual(verifyY);

  await recovery.fill('aaaaaaaaaa-bbbbbbbbbb');
  await verify.click();
  await expect(page.getByRole('alert')).toHaveText('Kode tidak cocok. Coba kode cadangan lain.');
  await expect(recovery).toHaveAttribute('aria-invalid', 'true');
  await expect(recovery).toBeFocused();
  await page.getByRole('button', { name: 'Gunakan kode 2FA', exact: true }).click();
  await expect(otp).not.toBeFocused();
  await expect(otp).toBeEmpty();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Kembali ke Masuk' }).click();
  await expect(page.locator('[name="identifier"]')).toBeVisible();
  await expect(page).toHaveURL(/\/login\?lang=id$/);
});

for (const scenario of [
  { path: 'two-factor-challenge', label: 'Kode enam digit', code: '123456' },
  { path: 'two-factor-recovery', label: 'Kode cadangan', code: 'aaaaaaaaaa-bbbbbbbbbb' },
]) {
  test(`rate-limited ${scenario.path} retains input without an inline error or retry`, async ({ page }) => {
    await page.route('**/api/v1/auth/login', (route) => route.fulfill({
      json: { two_factor: true, recovery_code_available: true },
    }));
    let attempts = 0;
    await page.route('**/api/v1/auth/' + scenario.path, (route) => {
      attempts++;
      return route.fulfill({ status: 429, headers: { 'Retry-After': '1' } });
    });
    await page.goto('/login?lang=id');
    await page.locator('[name="identifier"]').fill('synthetic@example.test');
    await page.locator('[name="password"]').fill('synthetic-password');
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    if (scenario.path === 'two-factor-recovery') {
      await page.getByRole('button', { name: 'Gunakan kode cadangan' }).click();
    }
    const input = page.getByLabel(scenario.label, { exact: true });
    await input.fill(scenario.code);
    await input.press('Enter');
    const toast = page.locator('[data-sonner-toast]');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveText('Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.');
    await expect(page.locator('main [role=alert]')).toHaveCount(0);
    await expect(input).toHaveValue(scenario.code);
    await expect(input).toBeFocused();
    const submit = page.getByRole('button', { name: 'Verifikasi', exact: true });
    await expect(submit).toBeDisabled();
    await input.press('Enter');
    await expect(submit).toBeEnabled();
    expect(attempts).toBe(1);
  });
}
