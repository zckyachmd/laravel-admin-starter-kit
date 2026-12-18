import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

const metrics = { total: 1284, active: 1195, disabled: 89, requires_setup: 0 };
const longName = 'Nara Lestari Prameswari Adiningrum Kusumawardhani Wijayakusuma Suryaningrat';
const longEmail = 'nara.lestari.prameswari.adiningrum.kusumawardhani@example.test';
const longTeam = 'Pengembangan Produk dan Layanan Regional Operasional Indonesia Timur';
const shortName = 'Nara Lestari';
const buildUser = (id: number) => ({
  id: fixtureId(id),
  name: id === 1 ? longName : 'Pengguna Demo ' + id,
  email: id === 1 ? longEmail : 'user' + id + '@example.test',
  is_admin: false,
  is_disabled: id % 7 === 0, status_revision: 1,
  platform_role: id === 1 ? 'app-admin' : null,
  teams: [{ id: fixtureId(3), name: id === 1 ? longTeam : 'Operasional' }, { id: fixtureId(4), name: 'Pengembangan Produk dan Layanan' }],
  security: { email_verified: id % 3 !== 0, passkey_configured: true, totp_configured: id % 2 === 0 },
});

for (const width of [1440, 768, 390, 320]) {
  test('directory proportions across data states at ' + width, async ({ page }, info) => {
    const locale = width === 768 ? 'en' : 'id';
    await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale, theme: 'light' } },
    } }));
    await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => {
      const q = new URL(route.request().url()).searchParams.get('q');
      const data = Array.from({ length: q === 'kosong' ? 0 : q === shortName ? 1 : 22 }, (_, i) => buildUser(i + 1));
      return route.fulfill({ json: { data, meta: { current_page: 1, last_page: 1, per_page: 25, total: data.length, can_export: true, stats: metrics,
        next_cursor: null, prev_cursor: null, teams: [{ id: fixtureId(3), name: 'Operasional' }, { id: fixtureId(4), name: 'Pengembangan Produk dan Layanan' }] } } });
    });
    await page.route(`**/api/v1/users/${fixtureId(1)}`, (route) => route.fulfill({ json: { data: buildUser(1) } }));
    await page.route(`**/api/v1/users/${fixtureId(2)}`, (route) => route.fulfill({ json: { data: buildUser(2) } }));
    await page.route(`**/api/v1/users/${fixtureId(1)}/security-recovery`, (route) => route.fulfill({ json: { data: { can_resend_verification: false } } }));

    async function capture(state: string) {
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' });
      expect(await page.locator('html').evaluate((doc) => doc.scrollWidth)).toBeLessThanOrEqual(width);
    }

    await page.goto('/users?lang=' + locale);
    const region = page.getByRole('region', { name: locale === 'id' ? 'Pengguna' : 'User Directory', exact: true });
    await expect(region.getByRole('rowheader')).toHaveCount(22);
    const rowHeights = await region.locator('tbody tr').evaluateAll((rows) =>
      rows.slice(0, 7).map((row) => row.getBoundingClientRect().height));
    expect(Math.max(...rowHeights) - Math.min(...rowHeights)).toBeLessThanOrEqual(1);
    const first = region.getByRole('row').nth(1);
    const indicator = first.getByText(longName, { exact: true });
    await expect(indicator).toHaveCSS('text-overflow', 'ellipsis');
    if (await first.locator('.users-row-expand').isVisible()) {
      await expect(indicator).toHaveCSS('white-space', 'normal');
      await expect(indicator).toHaveCSS('-webkit-line-clamp', '2');
      await expect(indicator).toHaveCSS('line-height', '17px');
      expect((await indicator.boundingBox())?.height).toBe(34);
      expect(rowHeights[0]).toBeGreaterThanOrEqual(64);
      const nameCell = (await first.locator('[data-column=name]').boundingBox())!;
      const status = (await first.locator('[data-column=status]').boundingBox())!;
      expect(nameCell.x + nameCell.width).toBeLessThanOrEqual(status.x + 1);
    } else {
      await expect(indicator).toHaveCSS('white-space', 'nowrap');
      expect(await indicator.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    }
    await expect(first.getByText(longEmail, { exact: true })).toHaveCSS('text-overflow', 'ellipsis');
    const disabledIdentity = region.getByRole('rowheader', { name: /Pengguna Demo 7/ });
    await expect(disabledIdentity).toBeVisible();
    await expect(disabledIdentity.locator('[data-status="disabled"]')).toHaveCount(0);
    if (width === 1440) {
      await expect(first.getByText(longTeam, { exact: true })).toHaveCSS('text-overflow', 'ellipsis');
      await expect(first.getByText('+1', { exact: true })).toBeVisible();
    }
    const action = await first.locator('.users-row-menu').boundingBox();
    expect(action?.height).toBeGreaterThanOrEqual(44);
    if (width < 620) expect((await first.locator('.users-row-expand').boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await capture('directory-dense');

    const filter = page.getByRole('button', { name: 'Filter', exact: true });
    const search = (await page.getByRole('search').locator('.ui-input-group').boundingBox())!;
    const filterFields = page.locator('.users-inline-filters [data-slot=select-trigger]');
    const compactToolbar = await filter.isVisible();
    expect(compactToolbar).toBe(width < 1440);
    if (compactToolbar) {
      await filter.click();
      await expect(filter).toHaveAttribute('aria-expanded', 'true');
      const control = (await filter.boundingBox())!;
      expect(control.y).toBeGreaterThanOrEqual(search.y + search.height);
    }
    await expect(filterFields).toHaveCount(2);
    for (const field of await filterFields.all()) {
      await expect(field).toBeVisible();
      const box = (await field.boundingBox())!;
      expect(box.height).toBe(44);
      if (compactToolbar) expect(box.y).toBeGreaterThan(search.y + search.height);
      else expect(Math.abs(box.y - search.y)).toBeLessThanOrEqual(1);
    }
    await capture('directory-filters');

    await page.goto('/users?lang=' + locale + '&q=' + encodeURIComponent(shortName));
    await expect(region.getByRole('rowheader')).toHaveCount(1);
    const singleHeight = (await region.boundingBox())!.height;
    expect(singleHeight).toBeGreaterThanOrEqual(105);
    expect(singleHeight).toBeLessThanOrEqual(120);
    await capture('directory-single');
    await page.goto('/users?lang=' + locale + '&q=kosong');
    await expect(page.getByText(locale === 'id' ? 'Tidak ada pengguna yang ditemukan.' : 'No users found.', { exact: true })).toBeVisible();
    const reset = await page.locator('.users-table-empty').getByRole('button').boundingBox();
    expect(reset?.height).toBe(44);
    await capture('directory-empty');

    await page.goto(`/users/${fixtureId(1)}?lang=` + locale + '&tab=security');
    const detail = page.getByRole('dialog', { name: locale === 'id' ? 'Detail pengguna' : 'User details' });
    await expect(detail.getByRole('heading', { name: longName })).toBeVisible();
    const tabs = detail.locator('.user-detail-tabs');
    expect(await tabs.evaluate((element) => element.scrollWidth)).toBe(await tabs.evaluate((element) => element.clientWidth));
    const heading = detail.getByRole('heading', { name: longName });
    await expect(heading).toHaveCSS('overflow-wrap', 'anywhere');
    const identity = detail.locator('.user-detail-identity');
    await expect(identity.getByText(longEmail, { exact: true })).toBeVisible();
    await expect(identity.locator('[data-presence]')).toHaveCount(0);
    const box = (await detail.boundingBox())!;
    expect(box.y).toBe(0);
    expect(width - box.x - box.width).toBe(0);
    expect(box.width).toBe(Math.min(660, width));
    expect(box.height).toBe(840);
    await expect(detail).toHaveCSS('border-radius', width >= 768 ? '12px 0px 0px 12px' : '0px');
    await capture('drawer-security');
    await detail.getByRole('link', { name: locale === 'id' ? 'Ringkasan' : 'Overview' }).click();
    const overview = detail.locator('.user-detail-summary');
    await expect(overview.getByText(longName, { exact: true })).toHaveCount(0);
    await expect(overview.getByText(longEmail, { exact: true })).toHaveCount(0);
    await capture('drawer-full-identity');

    // Safari-style keyboard occlusion: the panel stays inside the visual viewport and scrolls internally.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, { offsetTop: { configurable: true, value: 56 }, height: { configurable: true, value: 260 } });
      viewport.dispatchEvent(new Event('resize'));
    });
    const body = detail.locator('.ui-drawer-body');
    await expect.poll(async () => (await detail.boundingBox())?.y).toBe(56);
    await expect.poll(() => body.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    })).toBeGreaterThan(0);
    await expect(detail.getByRole('button', { name: /tutup detail|close user details/i })).toBeVisible();

    await detail.getByRole('button', { name: /tutup detail|close user details/i }).click();
    await expect(detail).toBeHidden();
  });
}

test.describe('rightward drawer motion', () => {
  test.use({ hasTouch: true });
  for (const width of [1440, 768, 390, 320]) {
    test('detail drawer enters and exits to the right at ' + width, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 840 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.addInitScript(() => {
        document.addEventListener('animationstart', (event) => {
          if (!(event.target instanceof HTMLElement) || event.target.dataset.slot !== 'drawer-content') return;
          document.documentElement.dataset.drawerAnimation = event.animationName;
          document.documentElement.dataset.drawerAnimationRoute = window.location.pathname;
          const animation = event.target.getAnimations().find((candidate) => candidate instanceof CSSAnimation && candidate.animationName === event.animationName);
          const frames = animation?.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [];
          document.documentElement.dataset.drawerKeyframes = frames.map((frame) => frame.translate).join(',');
        });
      });
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
        data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
        meta: { account_preferences: { locale: 'en', theme: 'light' } },
      } }));
      await page.route(`**/api/v1/users/${fixtureId(1)}`, (route) => route.fulfill({ json: { data: buildUser(1) } }));
      await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
        data: [buildUser(1)], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1,
          next_cursor: null, prev_cursor: null, stats: metrics },
      } }));
      await page.goto(`/users/${fixtureId(1)}?lang=en&from=q%3DNara`);
      const drawer = page.getByRole('dialog', { name: 'User details' });
      const html = page.locator('html');
      await expect(html).toHaveAttribute('data-drawer-animation', 'ui-drawer-enter');
      await expect(html).toHaveAttribute('data-drawer-keyframes', '100%,0px');
      await expect.poll(async () => {
        const bounds = await drawer.boundingBox();
        return Math.round(bounds!.x + bounds!.width);
      }).toBe(width);
      await page.screenshot({ path: info.outputPath('drawer-flush-right.png'), animations: 'disabled' });
      if (width === 1440) await page.mouse.click(24, 24);
      else if (width === 768) await page.touchscreen.tap(24, 24);
      else await drawer.getByRole('button', { name: 'Close user details' }).click();
      await expect(html).toHaveAttribute('data-drawer-animation', 'ui-drawer-exit');
      await expect(html).toHaveAttribute('data-drawer-keyframes', '0px,100%');
      await expect(html).toHaveAttribute('data-drawer-animation-route', `/users/${fixtureId(1)}`);
      await expect(page).toHaveURL(/\/users\?q=Nara&lang=en$/);
      await expect(drawer).toHaveCount(0);
      await expect(page.locator('.users-toolbar :is(button, input):focus')).toHaveCount(0);
    });
  }
});

test('native Back during drawer exit preserves its history entry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
    data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true } },
    meta: { account_preferences: { locale: 'en', theme: 'light' } },
  } }));
  await page.route(`**/api/v1/users/${fixtureId(1)}`, (route) => route.fulfill({ json: { data: buildUser(1) } }));
  await page.route(`**/api/v1/users/${fixtureId(1)}/security-recovery`, (route) => route.fulfill({ json: {
    data: { can_resend_verification: false },
  } }));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/, (route) => route.fulfill({ json: {
    data: [buildUser(1)], meta: { current_page: 1, last_page: 1, per_page: 25, total: 1,
      next_cursor: null, prev_cursor: null, stats: metrics },
  } }));
  await page.goto(`/users/${fixtureId(1)}?lang=en`);
  const drawer = page.getByRole('dialog', { name: 'User details' });
  await drawer.getByRole('link', { name: 'Security', exact: true }).click();
  await expect(page).toHaveURL(/tab=security/);
  await page.addStyleTag({ content: 'html:root:not([data-reduce-motion]) [data-slot=drawer-content][data-vaul-drawer][data-vaul-drawer-direction][data-state=closed][data-drawer-appearance] { animation-duration: 5s !important }' });
  await drawer.getByRole('button', { name: 'Close user details' }).click();
  await expect(page.locator('[data-slot=drawer-content]')).toHaveAttribute('data-state', 'closed');
  await page.goBack();
  await expect(page).toHaveURL(/\/users\/1\?lang=en$/);
  await expect(drawer).toHaveAttribute('data-state', 'open');
  await expect(drawer.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute('aria-current', 'page');
});
