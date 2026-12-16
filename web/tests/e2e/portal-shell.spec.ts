import { expect, test, type Locator } from '@playwright/test';

async function sampleRailMotion(toggle: Locator, targetWidth: number) {
  return toggle.evaluate(async (button, target) => {
    const rail = document.querySelector('.portal-sidebar')!;
    const read = () => {
      const brand = rail.querySelector('.portal-mark')!.getBoundingClientRect();
      const home = rail.querySelector('a.portal-nav-item > svg')!.getBoundingClientRect();
      const users = rail.querySelector('button.portal-nav-item > svg')!.getBoundingClientRect();
      return {
        width: rail.getBoundingClientRect().width,
        brandX: brand.left + brand.width / 2, brandY: brand.top + brand.height / 2,
        homeX: home.left + home.width / 2, homeY: home.top + home.height / 2,
        usersX: users.left + users.width / 2, usersY: users.top + users.height / 2,
        labelOpacity: Number(getComputedStyle(rail.querySelector('.portal-nav-name')!).opacity),
      };
    };
    const samples = [read()];
    (button as HTMLButtonElement).click();
    const deadline = performance.now() + 450;
    do {
      await new Promise(requestAnimationFrame);
      samples.push(read());
    } while (performance.now() < deadline && Math.abs(samples.at(-1)!.width - target) > 0.1);
    return samples;
  }, targetWidth);
}

function expectSmoothRail(samples: Awaited<ReturnType<typeof sampleRailMotion>>) {
  for (const key of ['brandX', 'brandY', 'homeX', 'usersX'] as const) {
    const positions = samples.map((frame) => frame[key]);
    expect(Math.max(...positions) - Math.min(...positions), key).toBeLessThan(1);
  }
  for (const key of ['homeY', 'usersY'] as const) {
    const initial = samples[0]![key];
    const settled = samples.at(-1)![key];
    const [low, high] = [Math.min(initial, settled), Math.max(initial, settled)];
    expect(high - low, key).toBeGreaterThan(8);
    expect(samples.some((frame) => frame[key] > low + 1 && frame[key] < high - 1), key).toBe(true);
  }
}


test('signed-in shell keeps one dropdown, persists preferences and returns focus from the mobile drawer', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm --prefix web run test:e2e.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  const expand = page.getByRole('button', { name: 'Collapse sidebar' });
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '232px');
  await expect(page.locator('.portal-sidebar .portal-shell-brand-copy')).toContainText('Internal workspace');
  await expect(page.locator('.portal-breadcrumb')).toHaveCSS('border-inline-start-width', '1px');
  await expect(page.locator('.portal-shell-account-slot')).toHaveCSS('border-inline-start-width', '1px');

  await expect(page.locator('.dashboard-hero')).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.dashboard-hero')).toHaveCSS('animation-name', 'dashboard-enter');
  const workspace = page.locator('.portal-workspace');
  await expect(workspace).toHaveCSS('transition-duration', '0s');
  const dashboard = page.getByRole('link', { name: 'Dashboard', exact: true });
  const diagnostics = page.getByRole('link', { name: 'Diagnostics', exact: true });
  const idle = await diagnostics.evaluate((node) => getComputedStyle(node).backgroundColor);
  const selected = await dashboard.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(selected).not.toBe(idle);
  expect(await dashboard.evaluate((node) => {
    const marker = getComputedStyle(node, '::before');
    return { width: marker.width, height: marker.height, inset: marker.insetInlineStart };
  })).toEqual({ width: '2px', height: '13px', inset: '4px' });
  await diagnostics.hover();
  await expect(diagnostics).not.toHaveCSS('background-color', idle);
  await expect(diagnostics).not.toHaveCSS('background-color', selected);
  const collapseFrames = await sampleRailMotion(expand, 56);
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');
  expect(collapseFrames.some(({ width }) => width > 57 && width < 231)).toBe(true);
  expectSmoothRail(collapseFrames);
  await page.getByRole('button', { name: 'Expand sidebar' }).focus();
  const railGroup = page.getByRole('button', { name: 'Users', exact: true });
  await railGroup.press('ArrowDown');
  await expect(page.getByRole('group', { name: 'Users' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(railGroup).toBeFocused();

  const expandFrames = await sampleRailMotion(page.getByRole('button', { name: 'Expand sidebar' }), 232);
  const intermediateFrames = expandFrames.filter(({ width }) => width > 57 && width < 231);
  expect(intermediateFrames.length).toBeGreaterThan(0);
  expect(intermediateFrames.some(({ labelOpacity }) => labelOpacity > 0)).toBe(true);
  expectSmoothRail(expandFrames);
  await expect(page.locator('.portal-sidebar .portal-nav-name').first()).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: 'Collapse sidebar' }).press('Enter');
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');
  await page.getByRole('button', { name: 'Expand sidebar' }).focus();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(workspace).toHaveCSS('transition-duration', '0s');
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeFocused();
  await page.getByRole('button', { name: 'Expand sidebar' }).press('Enter');
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '232px');
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.portal-footer')).toHaveCSS('min-height', '36px');

  await expect(page.getByRole('button', { name: 'Language: English' })).toHaveCount(0);
  const search = page.getByRole('button', { name: 'Search commands' });
  expect((await search.boundingBox())?.width).toBeGreaterThanOrEqual(220);
  const notifications = page.getByRole('button', { name: 'Notifications', exact: true });
  await notifications.click();
  const notificationPanel = page.getByRole('group', { name: 'Notifications', exact: true });
  await expect(notificationPanel).toBeVisible();
  const account = page.getByRole('button', { name: 'Account menu' });
  await account.click();
  await expect(notificationPanel).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Page location' }).click();
  await expect(account).toHaveAttribute('aria-expanded', 'false');

  const toggleTheme = page.getByRole('button', { name: 'Switch appearance' });
  const originalTheme = await page.locator('html').getAttribute('data-portal-theme');
  await toggleTheme.click();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', originalTheme === 'dark' ? 'light' : 'dark');
  await account.click();
  await expect(page.getByRole('link', { name: 'Help', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Appearance', exact: true })).toHaveCount(0);
  await page.goto('/account?lang=en#account-appearance');
  await expect(page).toHaveURL(/\/account\?lang=en#account-appearance$/);
  await page.getByRole('combobox', { name: /Language|Bahasa/ }).click();
  await page.getByRole('option', { name: 'Bahasa Indonesia' }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page).toHaveURL(/\/account#account-appearance$/);
  await page.getByRole('link', { name: 'Dasbor', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page).toHaveTitle('Dasbor - Laravel Portal Starter Kit');

  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width < 768) {
      const controls = await page.locator('.portal-topbar').evaluate((topbar) => {
        const selector = '.portal-shell-mobile-toggle, .portal-shell-utilities .portal-shell-icon, .portal-shell-account-slot .portal-shell-icon';
        return Array.from(topbar.querySelectorAll(selector)).map((node) => {
          const { left, right, width, height } = node.getBoundingClientRect();
          return { left, right, width, height };
        });
      });
      expect(controls).toHaveLength(4);
      expect(controls.every((control, index) => control.width >= 44 && control.height >= 44 &&
        control.left >= (controls[index - 1]?.right ?? 0) && control.right <= width), JSON.stringify({ width, controls })).toBe(true);
    }
  }
  await expect(page.locator('.portal-footer')).toHaveCSS('min-height', '44px');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await expect(page.getByRole('button', { name: 'Tutup menu' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.click();
  const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
  await drawer.getByRole('button', { name: 'Pengguna', exact: true }).click();
  await drawer.getByRole('link', { name: 'Daftar Pengguna' }).click();
  await expect(page).toHaveURL(/\/users$/);
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('main')).toBeFocused();

  // This suite shares a synthetic account across journeys; leave its defaults intact.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/account#account-appearance');
  await page.getByRole('combobox', { name: /Language|Bahasa/ }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Simpan preferensi' }).click();
  await expect(page).toHaveURL(/\/account#account-appearance$/);
  await expect(page).toHaveTitle('Account - Laravel Portal Starter Kit');
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Instance Settings' })).toBeVisible();
  await expect(page).toHaveTitle('Instance Settings - Laravel Portal Starter Kit');
  await page.goto('/account#account-appearance');
  await page.locator('input[name=theme][value=system] + span').click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', 'system');
});

test('pins the team footer while navigation scrolls in the desktop rail and mobile drawer', async ({ page }, testInfo) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm --prefix web run test:e2e.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const sidebar = page.locator('.portal-sidebar');
  const desktopTeam = sidebar.locator('.portal-shell-team');
  const desktopNav = sidebar.getByRole('navigation', { name: 'Primary navigation' });
  const appFooter = page.locator('.portal-footer');
  await expect(desktopTeam).toBeVisible();
  await expect(desktopTeam.locator('.portal-team-mark')).not.toBeEmpty();
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), animations: 'disabled' });
  // Reproduce a longer menu without depending on the fixture's current number of modules.
  const longMenu = await page.addStyleTag({ content: '.portal-nav-scroll > section:first-child { padding-bottom: 1100px; }' });

  async function expectPinned(nav: Locator, footer: Locator) {
    const before = await footer.boundingBox();
    expect(before).not.toBeNull();
    const scrolled = await nav.evaluate(async (node) => {
      node.scrollTop = node.scrollHeight;
      await new Promise(requestAnimationFrame);
      return node.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);
    expect(await footer.boundingBox()).toEqual(before);
    const navigation = await nav.boundingBox();
    expect(navigation!.y + navigation!.height).toBeLessThanOrEqual(before!.y);
  }

  await expectPinned(desktopNav, desktopTeam);
  expect((await desktopTeam.boundingBox())!.y).toBeCloseTo((await appFooter.boundingBox())!.y, 0);
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(sidebar).toHaveCSS('width', '56px');
  await expectPinned(desktopNav, desktopTeam);
  const users = sidebar.getByRole('button', { name: 'Users', exact: true });
  await users.press('ArrowDown');
  const dropdown = sidebar.getByRole('group', { name: 'Users', exact: true });
  await expect(dropdown).toBeVisible();
  const panel = (await dropdown.boundingBox())!;
  const rail = (await sidebar.boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(rail.x + rail.width);
  await dropdown.getByRole('link', { name: 'User Directory' }).hover();
  await page.keyboard.press('Escape');
  await expect(users).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
  const drawerTeam = drawer.locator('.portal-shell-team');
  const drawerNav = drawer.getByRole('navigation', { name: 'Primary navigation' });
  await expectPinned(drawerNav, drawerTeam);
  await longMenu.evaluate((node) => node.parentNode?.removeChild(node));
  await drawerNav.evaluate((node) => { node.scrollTop = 0; });
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), animations: 'disabled' });
});

test('keeps the desktop sidebar choice on reload without changing the mobile drawer', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Collapse sidebar', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar', exact: true })).toBeVisible();
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');

  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(menu.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Expand sidebar', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Collapse sidebar', exact: true })).toBeVisible();
});
