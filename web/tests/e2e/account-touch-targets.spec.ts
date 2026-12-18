import { expect, test, type Locator } from '../cross-app-test';

for (const { width, locale } of [
  { width: 320, locale: 'id' },
  { width: 390, locale: 'en' },
  { width: 768, locale: 'id' },
  { width: 1440, locale: 'en' },
] as const) {
  const touch = width < 1440;
  test.describe(`Account controls at ${width}px (${locale})`, () => {
    test.use({ viewport: { width, height: 900 }, isMobile: touch, hasTouch: touch });
    test('keep action targets and dialog widths proportionate', async ({ page }) => {
      test.setTimeout(65_000);

      const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
      if (!password) throw new Error('Run with the disposable cross-app fixture.');
      const use = (locator: Locator) => touch ? locator.tap() : locator.click();
      const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
      const screenshot = async (name: string) => {
        if (capture) await page.screenshot({ path: `${capture}/${width}-${name}.png`, animations: 'disabled' });
      };
      const height = async (locator: Locator) => (await locator.boundingBox())?.height ?? 0;
      const min = touch ? 44 : 36;
      await page.emulateMedia({ colorScheme: locale === 'id' ? 'dark' : 'light', reducedMotion: 'reduce' });
      const csrf = await page.request.get('/api/v1/auth/csrf');
      expect(csrf.ok()).toBe(true);
      const cookie = (await page.context().cookies()).find(({ name }) => name === 'XSRF-TOKEN');
      if (!cookie) throw new Error('Disposable fixture did not issue a CSRF cookie.');
      const response = await page.request.post('/api/v1/auth/login', {
        data: { email: 'browser-fixture@example.test', password },
        headers: { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(cookie.value) },
      });
      expect(response.ok()).toBe(true);

      await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
        email: 'browser-fixture@example.test', status: 'verified', pending_email: null, pending_expired: false, can_deliver: true,
      } } }));
      await page.route('**/api/v1/account/sessions', (route) => route.fulfill({ json: { data: [
        { device_label: 'Chrome / macOS', is_current: true, session_token: null, last_active_at: '2026-12-18T00:00:00Z' },
        { device_label: 'Safari / iPhone', is_current: false, session_token: 'synthetic', last_active_at: '2026-12-17T00:00:00Z' },
      ] } }));
      await page.goto(`/account?lang=${locale}#account-profile`);
      expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(touch);
      const tab = (name: string) => page.locator(`.account-tabs a[href$="#account-${name}"]`);
      const edit = page.locator('.account-hero-edit');
      const photo = page.locator('.account-hero-photo');
      const email = page.locator('.account-email-actions > button').first();
      await expect(email).toBeVisible();
      const sizes: Record<string, number> = {
        tab: await height(tab('profile')), edit: await height(edit), photo: await height(photo), email: await height(email),
      };
      await screenshot('profile');
      await use(edit);
      const editDialog = page.getByRole('dialog');
      await expect(editDialog).toBeVisible();
      sizes.profileField = await height(editDialog.locator('input[name=name]'));
      sizes.profileSave = await height(editDialog.locator('button[type=submit]'));
      await page.keyboard.press('Escape');
      await expect(edit).toBeFocused();

      await use(tab('appearance'));
      const preferences = page.locator('.account-preferences form');
      await expect(preferences).toBeVisible();
      sizes.language = await height(preferences.getByRole('combobox'));
      sizes.theme = await height(preferences.locator('fieldset label').first());
      sizes.zone = await height(preferences.locator('.account-row > button[aria-haspopup=dialog]'));
      sizes.save = await height(preferences.locator('button[type=submit]'));
      await screenshot('preferences');

      await use(tab('security'));
      const security = page.locator('.account-signin-methods');
      await expect(security).toBeVisible();
      sizes.security = await height(security.locator(':scope > .account-row > button').first());
      await screenshot('security');

      await use(tab('sessions'));
      const refresh = page.locator('.account-sessions-refresh');
      const end = page.locator('.account-sessions li button');
      await expect(end).toBeVisible();
      sizes.refresh = await height(refresh);
      sizes.end = await height(end);
      if (touch) expect((await refresh.boundingBox())?.width).toBeGreaterThanOrEqual(44);
      await use(end);
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      sizes.cancel = await height(dialog.locator('.account-dialog-footer button').first());
      sizes.close = await height(dialog.locator('.ui-dialog-icon'));
      const dialogWidth = (await dialog.boundingBox())!.width;
      const rem = await page.locator('html').evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
      await screenshot('session-confirm');
      await page.keyboard.press('Escape');
      await expect(end).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      for (const [name, size] of Object.entries(sizes)) expect(size, name).toBeGreaterThanOrEqual(min);
      expect(dialogWidth).toBeLessThanOrEqual(Math.min(25 * rem, width - 24));
    });
  });
}
