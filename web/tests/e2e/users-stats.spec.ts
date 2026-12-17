import { expect, test } from '../cross-app-test';

for (const { width, locale, theme } of [
  { width: 1440, locale: 'en', theme: 'light' },
  { width: 390, locale: 'id', theme: 'light' },
  { width: 320, locale: 'id', theme: 'dark' },
]) test.describe(`stats at ${width}px`, () => {
  const touch = width < 640;
  test.use({ hasTouch: touch, colorScheme: theme as 'dark' | 'light' });

  test(`user metrics and page description at ${width}px (${locale})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 840 });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: 7, name: 'Fixture Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale, theme } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
      data: [{ id: 42, name: 'Synthetic User', email: 'row@example.test', is_admin: false, is_disabled: false, teams: [] }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, next_cursor: null, prev_cursor: null,
        stats: { total: 12_843, active: 12_798, disabled: 42, requires_setup: 3 } },
    } }));
    await page.goto('/users?lang=' + locale);
    const header = page.locator('.users-directory-heading');
    await expect(header.getByRole('heading', { level: 1 })).toHaveText(locale === 'id' ? 'Pengguna' : 'User Directory');
    await expect(header.getByRole('heading')).not.toBeFocused();
    await expect(header.locator('p')).toHaveText(locale === 'id'
      ? 'Cari akun, kelola akses, atau bantu pengguna masuk.'
      : 'Find an account, manage access, or help someone sign in.');
    const metrics = page.locator('dl.users-metrics');
    await expect(metrics.locator('dt')).toHaveText(locale === 'id' ? ['Total akun', 'Aktif', 'Nonaktif'] : ['Total accounts', 'Active', 'Disabled']);
    await expect(metrics.locator('dd')).toHaveText(['12,843', '12,798', '42'].map((value) => locale === 'id' ? value.replace(',', '.') : value));
    await expect(page.getByText(locale === 'id' ? 'Semua akun' : 'All accounts', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(await metrics.locator('.users-metric').evaluateAll((cards) => cards.every((card) => card.scrollWidth <= card.clientWidth))).toBe(true);
    await expect(metrics.locator('.users-metric-dot')).toHaveCount(0);
    const totalMetric = metrics.locator('[data-kind=total]');
    const totalIcon = totalMetric.locator('.users-metric-icon');
    await expect(totalIcon.locator('svg')).toHaveAttribute('width', '14');
    if (touch) await expect(totalIcon).toBeHidden();
    else {
      const [metricBounds, iconBounds] = await Promise.all([totalMetric.boundingBox(), totalIcon.boundingBox()]);
      expect(iconBounds!.y - metricBounds!.y).toBeLessThanOrEqual(14);
      expect(metricBounds!.x + metricBounds!.width - (iconBounds!.x + iconBounds!.width)).toBeLessThanOrEqual(15);
      expect(iconBounds!.width).toBeLessThanOrEqual(32);
    }
    const boxes = await metrics.locator('.users-metric-label').evaluateAll((labels) => labels.map((label) => {
      const text = label.querySelector('span')!.getBoundingClientRect();
      const trigger = label.querySelector('button')!.getBoundingClientRect();
      const icon = label.querySelector('svg')!.getBoundingClientRect();
      return { gap: trigger.left - text.right, center: (icon.top + icon.bottom - text.top - text.bottom) / 2, size: icon.width };
    }));
    for (const box of boxes) {
      expect(box.gap).toBe(4);
      expect(Math.abs(box.center)).toBeLessThanOrEqual(1);
      expect(box.size).toBe(13);
    }
    const trigger = page.getByRole('button', { name: width === 390 ? 'Arti status Nonaktif' : locale === 'id' ? 'Arti status Aktif' : 'About Active' });
    const tooltip = page.locator('[data-slot=tooltip-content]');
    const counts = () => metrics.locator('dd').evaluateAll((values) => values.map((element) => element.getBoundingClientRect().toJSON()));
    const before = await counts();
    await page.screenshot({ path: info.outputPath('users-stats.png'), animations: 'disabled' });
    if (touch) {
      const label = trigger.locator('..').locator('span').first();
      const bounds = (await label.boundingBox())!;
      await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    } else {
      await trigger.hover();
      await expect(tooltip).toBeVisible();
      const openTip = (await tooltip.boundingBox())!;
      await page.mouse.move(openTip.x + openTip.width / 2, openTip.y + openTip.height / 2, { steps: 8 });
      await expect(tooltip).toBeVisible();
      const outside = (await header.locator('p').boundingBox())!;
      await page.mouse.move(outside.x + 12, outside.y + outside.height / 2, { steps: 8 });
      await expect(tooltip).toBeHidden();
      await page.getByRole('main').focus();
      await page.keyboard.press('Tab');
      await expect(trigger).toBeFocused();
    }
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(width === 390 ? 'Akses masuk diblokir' : locale === 'id' ? 'Bukan status online' : 'not online presence');
    expect(await counts()).toEqual(before);
    const tip = (await tooltip.boundingBox())!;
    const triggerBounds = (await trigger.boundingBox())!;
    const gap = tip.y < triggerBounds.y ? triggerBounds.y - (tip.y + tip.height) : tip.y - (triggerBounds.y + triggerBounds.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(18);
    expect(tip.x).toBeGreaterThanOrEqual(0);
    expect(tip.x + tip.width).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('users-stats-tooltip.png'), animations: 'disabled' });
    if (touch) {
      await trigger.tap();
      await expect(tooltip).toBeHidden();
      await trigger.tap();
      await expect(tooltip).toBeVisible();
      await header.locator('p').tap();
      await expect(tooltip).toBeHidden();
    } else {
      await trigger.press('Escape');
      await expect(tooltip).toBeHidden();
      await expect(trigger).toBeFocused();
    }
    const activeInfo = metrics.locator('[data-kind=active] button');
    const disabledInfo = metrics.locator('[data-kind=disabled] button');
    const openInfo = (target: typeof trigger) => touch ? target.tap() : target.hover();
    await openInfo(activeInfo);
    await expect(tooltip).toHaveCount(1);
    await expect(tooltip).toContainText(locale === 'id' ? 'Bukan status online' : 'not online presence');
    await openInfo(disabledInfo);
    await expect(tooltip).toHaveCount(1);
    await expect(tooltip).toContainText(locale === 'id' ? 'Akses masuk diblokir' : 'Sign-in is blocked');
  });
});
