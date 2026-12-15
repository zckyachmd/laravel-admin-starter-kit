import { expect, test } from '@playwright/test';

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
  expect(await dashboard.evaluate((node) => getComputedStyle(node, '::before').width)).toBe('3px');
  await diagnostics.hover();
  await expect(diagnostics).not.toHaveCSS('background-color', idle);
  await expect(diagnostics).not.toHaveCSS('background-color', selected);
  const frames = await expand.evaluate(async (button) => {
    const rail = document.querySelector('.portal-sidebar')!;
    const icon = rail.querySelector('a.portal-nav-item > svg')!;
    const samples: { width: number; center: number }[] = [];
    const read = () => {
      const rect = icon.getBoundingClientRect();
      samples.push({ width: rail.getBoundingClientRect().width, center: rect.left + rect.width / 2 });
    };
    read();
    (button as HTMLButtonElement).click();
    const deadline = performance.now() + 450;
    do {
      await new Promise(requestAnimationFrame);
      read();
    } while (performance.now() < deadline && samples.at(-1)!.width > 56);
    return samples;
  });
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');
  expect(frames.some(({ width }) => width > 57 && width < 231)).toBe(true);
  expect(Math.max(...frames.map(({ center }) => center)) - Math.min(...frames.map(({ center }) => center))).toBeLessThan(1);
  await page.getByRole('button', { name: 'Expand sidebar' }).focus();
  const railGroup = page.getByRole('button', { name: 'Users', exact: true });
  await railGroup.press('ArrowDown');
  await expect(page.getByRole('group', { name: 'Users' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(railGroup).toBeFocused();
  await page.getByRole('button', { name: 'Expand sidebar' }).focus();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(workspace).toHaveCSS('transition-duration', '0s');
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeFocused();
  await page.getByRole('button', { name: 'Expand sidebar' }).press('Enter');
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '232px');
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.portal-footer')).toHaveCSS('min-height', '36px');

  const language = page.getByRole('button', { name: 'Language: English' });
  await language.focus();
  await language.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'English', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(language).toBeFocused();
  await expect(language).toHaveAttribute('aria-expanded', 'false');
  await language.click();
  const account = page.getByRole('button', { name: 'Account menu' });
  await account.click();
  await expect(language).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Page location' }).click();
  await expect(account).toHaveAttribute('aria-expanded', 'false');

  const toggleTheme = page.getByRole('button', { name: 'Switch appearance' });
  const originalTheme = await page.locator('html').getAttribute('data-portal-theme');
  await toggleTheme.click();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', originalTheme === 'dark' ? 'light' : 'dark');
  await language.click();
  await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bahasa: Bahasa Indonesia' })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page).toHaveTitle('Dasbor - Laravel Portal Starter Kit');

  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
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
  await page.goto('/account?lang=en');
  await page.getByRole('button', { name: 'Language: English' }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page).toHaveTitle('Account - Laravel Portal Starter Kit');
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Portal settings' })).toBeVisible();
  await expect(page).toHaveTitle('Portal settings - Laravel Portal Starter Kit');
  await page.goto('/account');
  await page.locator('select[name=theme]').selectOption('system');
  await page.getByRole('button', { name: 'Save theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', 'system');
});
