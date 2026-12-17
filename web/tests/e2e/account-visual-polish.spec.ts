import { expect, test } from '../cross-app-test';

for (const width of [320, 1440]) {
  test(`account surfaces stay proportionate on a ${width}px light/dark viewport`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width < 500 ? 'dark' : 'light' });
    await page.goto('/login?lang=id');
    await page.locator('[name=identifier]').fill('browser-fixture@example.test');
    await page.locator('[name=password]').fill(password);
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('heading', { name: 'Dasbor', exact: true })).toBeVisible();
    await page.route('**/api/v1/account/email', (route) => route.fulfill({ json: { data: {
      email: 'browser-fixture@example.test', status: 'verified', pending_email: null, pending_expired: false, can_deliver: true,
    } } }));
    await page.goto('/account?lang=id#account-profile');
    const tabs = page.getByRole('navigation', { name: 'Pengaturan akun' });
    const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
    await expect(page.getByText('browser-fixture@example.test', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText(/Pengiriman email tidak tersedia/)).toHaveCount(0);
    const avatar = page.locator('.account-profile-hero .portal-avatar');
    await expect(avatar).toHaveCSS('border-radius', '50%');
    await expect(avatar).toHaveCSS('overflow', 'hidden');
    const badge = page.getByRole('img', { name: 'Alamat email terverifikasi' });
    await expect(badge).toBeVisible();
    const nameRect = (await page.locator('.account-profile-intro h2 > span:first-child').boundingBox())!;
    const badgeRect = (await badge.boundingBox())!;
    expect(Math.abs(nameRect.y + nameRect.height / 2 - badgeRect.y - badgeRect.height / 2)).toBeLessThan(1);
    await expect(page.locator('.account-profile-intro')).not.toContainText('Profil pribadi');
    await badge.focus();
    await expect(page.getByRole('tooltip')).toHaveText('Alamat email terverifikasi');
    await page.keyboard.press('Escape');
    await expect(page.locator('.account-email-actions').getByRole('button', { name: 'Ganti email' })).toBeVisible();
    const related = page.locator('.account-related');
    await expect(related.getByRole('heading', { name: 'Pengaturan terkait' })).toBeVisible();
    const identityCard = (await page.locator('.account-identity').boundingBox())!;
    const relatedCard = (await related.boundingBox())!;
    if (width < 500) expect(relatedCard.y).toBeGreaterThan(identityCard.y);
    else {
      expect(relatedCard.y).toBe(identityCard.y);
      expect(relatedCard.height).toBe(identityCard.height);
    }
    if (capture) await page.screenshot({ path: `${capture}/profil-${width}.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
    const editProfile = page.getByRole('dialog', { name: 'Edit profil' });
    await expect(editProfile).toBeVisible();
    await expect(editProfile.getByText(/browser-fixture@example\.test|Gunakan Ganti email/)).toHaveCount(0);
    await editProfile.locator('input[name=name]').fill('Browser QA');
    await editProfile.getByRole('button', { name: 'Simpan profil', exact: true }).click();
    await expect(editProfile).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /^Browser QA\b/ })).toBeVisible();
    await expect(page.locator('[data-sonner-toast]').getByText('Profil tersimpan.', { exact: true })).toBeVisible();
    await expect(page.locator('.account-profile').getByText('Profil tersimpan.', { exact: true })).toHaveCount(0);
    if (width === 1440) {
      await page.getByRole('button', { name: 'Tambah foto', exact: true }).click();
      const photoData = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#245340';
        ctx.fillRect(0, 0, 256, 256);
        return canvas.toDataURL('image/png').split(',')[1]!;
      });
      await page.getByLabel('Pilih foto', { exact: true }).setInputFiles({
        name: 'avatar.png', mimeType: 'image/png', buffer: Buffer.from(photoData, 'base64'),
      });
      await page.getByRole('button', { name: 'Simpan foto', exact: true }).click();
      const toasts = page.locator('[data-sonner-toast]');
      await expect(toasts.getByText('Foto profil tersimpan.', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Kelola foto', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Hapus foto', exact: true }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Hapus foto', exact: true }).click();
      await expect(toasts.getByText('Foto profil dihapus.', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Tambah foto', exact: true })).toBeVisible();
      await expect(page.locator('.account-profile').getByText(/Foto profil (tersimpan|dihapus)[.]/)).toHaveCount(0);
    }
    await related.getByRole('link', { name: /^Preferensi/ }).click();
    const language = page.getByRole('combobox', { name: 'Bahasa', exact: true });
    await expect(language).toHaveAttribute('data-slot', 'select-trigger');
    await expect(page.getByText(/^Contoh tampilan waktu:/)).toHaveCount(0);
    const card = page.locator('.portal-account-anchor > .ui-panel');
    const treatment = () => card.evaluate((element) => {
      const style = getComputedStyle(element);
      const icon = element.querySelector('.account-card-icon')!.getBoundingClientRect();
      return [style.padding, style.borderRadius, style.backgroundColor, style.borderColor, icon.width, icon.height];
    });
    const preferencesCard = await treatment();
    if (capture) await page.screenshot({ path: `${capture}/preferensi-${width}.png`, animations: 'disabled' });
    await language.press('Space');
    await expect(page.getByRole('listbox')).toBeVisible();
    if (capture) await page.screenshot({ path: `${capture}/select-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    await expect(card.getByText('Preferensi tersimpan.', { exact: true })).toHaveCount(0);
    await tabs.getByRole('link', { name: 'Keamanan', exact: true }).click();
    await expect(card.getByRole('heading', { name: 'Cara masuk' })).toBeVisible();
    expect(await treatment()).toEqual(preferencesCard);
    const methods = card.locator(':scope > .account-row > button');
    expect(await methods.count()).toBeGreaterThanOrEqual(1);
    const actionRects = await methods.evaluateAll((buttons) => buttons.map((button) => {
      const { x, width, height } = button.getBoundingClientRect();
      return [x, width, height];
    }));
    expect(actionRects.every((rect) => rect[0] === actionRects[0]![0] && rect[1] === actionRects[0]![1] && rect[2] === actionRects[0]![2])).toBe(true);
    if (capture) await page.screenshot({ path: `${capture}/keamanan-${width}.png`, animations: 'disabled' });
    await page.getByRole('link', { name: 'Periksa perangkat yang masih masuk' }).click();
    await expect(page.getByText('Sesi ini', { exact: true })).toBeVisible();
    expect(await treatment()).toEqual(preferencesCard);
    const refresh = page.getByRole('button', { name: 'Muat ulang sesi' });
    if (width < 500) {
      expect((await refresh.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      expect((await refresh.boundingBox())?.width).toBe(44);
    }
    if (capture) await page.screenshot({ path: `${capture}/sesi-${width}.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      await tabs.getByRole('link', { name: 'Preferensi' }).click();
      const dark = page.getByRole('radio', { name: 'Gelap' });
      const light = page.getByRole('radio', { name: 'Terang' });
      await (await dark.isChecked() ? light : dark).press('Space');
      await expect(card.getByText('Perubahan belum disimpan.', { exact: true })).toBeVisible();
      await card.getByRole('button', { name: 'Simpan preferensi' }).click();
      await expect(page.locator('[data-sonner-toast]').getByText('Preferensi tersimpan.', { exact: true })).toBeVisible();
      await expect(card.getByText('Preferensi tersimpan.', { exact: true })).toHaveCount(0);
      await expect(card.getByText('Perubahan belum disimpan.', { exact: true })).toHaveCount(0);
    }
    await tabs.getByRole('link', { name: 'Preferensi' }).click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const motion = page.getByRole('switch', { name: 'Kurangi animasi' });
    const dot = page.locator('.portal-service-status[data-service-status=connected] .portal-service-dot');
    const heartbeat = () => dot.evaluate((element) => getComputedStyle(element, '::after').animationName);
    await expect(motion).not.toBeChecked();
    await expect.poll(heartbeat).toBe('portal-service-heartbeat');
    const save = card.getByRole('button', { name: 'Simpan preferensi' });
    const saveDisabled = await save.isDisabled();
    await motion.press('Space');
    await expect(motion).toBeChecked();
    await expect(page.locator('[data-sonner-toast]').getByText('Animasi dikurangi.', { exact: true })).toBeVisible();
    await expect.poll(heartbeat).toBe('none');
    expect(await save.isDisabled()).toBe(saveDisabled);
    await page.reload();
    await expect(motion).toBeChecked();
    await expect.poll(heartbeat).toBe('none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await motion.press('Space');
    await expect(motion).not.toBeChecked();
    await expect(page.locator('[data-sonner-toast]').getByText('Animasi mengikuti pengaturan sistem.', { exact: true })).toBeVisible();
    await expect.poll(heartbeat).toBe('none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(heartbeat).toBe('portal-service-heartbeat');
    if (width === 1440) {
      const push = page.getByRole('switch', { name: 'Notifikasi push' });
      await expect(push).toBeChecked();
      await push.press('Space');
      const persisted = page.waitForResponse((response) => response.url().endsWith('/api/v1/account/preferences')
        && response.request().method() === 'PUT');
      await save.click();
      const response = await persisted;
      expect(response.ok()).toBe(true);
      expect(response.request().postDataJSON()).toMatchObject({ web_push_enabled: false });
      expect(await response.json()).toMatchObject({ data: { web_push_enabled: false } });
      await page.reload();
      await expect(push).not.toBeChecked();
      await expect(page.getByRole('button', { name: 'Notifikasi', exact: true })).toBeVisible();
    }
  });
}
