import { expect, test } from '../cross-app-test';

for (const width of [1440, 390]) {
  test(`account menu actions, Help, and sign-out work at ${width}px`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const account = page.getByRole('button', { name: 'Account menu' });
    await account.click();
    const menu = page.getByRole(width === 1440 ? 'group' : 'dialog', { name: 'Account menu' });
    await expect(menu).toBeVisible();
    for (const label of ['Profile', 'Security', 'Help']) {
      await expect(menu.getByRole('link', { name: label, exact: true }).locator('svg')).toBeVisible();
    }
    const signOut = menu.getByRole('button', { name: 'Sign out' });
    await expect(signOut.locator('svg')).toBeVisible();
    const divider = menu.locator('.portal-account-signout');
    await expect(divider).toHaveCSS('border-top-width', '1px');
    expect(await divider.evaluate((node) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--line)';
      node.append(probe);
      const matches = getComputedStyle(node).borderTopColor === getComputedStyle(probe).color;
      probe.remove();
      return matches;
    })).toBe(true);
    await menu.getByRole('link', { name: 'Security', exact: true }).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/\/account\?lang=en#account-security$/);
    await expect(page.locator('#account-security')).toBeFocused();

    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Help' })).toHaveCount(0);
    if (width === 1440) {
      const content = page.getByRole('main');
      const topbar = page.locator('.portal-topbar');
      const initial = await topbar.boundingBox();
      await content.evaluate((node) => { node.scrollTop = 120; });
      expect((await topbar.boundingBox())?.y).toBe(initial?.y);
      await expect(content).toHaveCSS('scrollbar-width', 'thin');
    }
    await account.click();
    await expect(menu.getByRole('link', { name: 'Appearance', exact: true })).toHaveCount(0);
    await menu.getByRole('link', { name: 'Help', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeVisible();
    const guideSearch = page.getByRole('searchbox', { name: 'User guides' });
    await guideSearch.fill('account and security');
    await expect(page.getByRole('link', { name: 'Account and security', exact: true })).toBeVisible();
    await expect(page.locator('.portal-help').getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
    await guideSearch.fill('no such guide');
    await expect(page.locator('.portal-help').getByRole('status')).toContainText('No results for “no such guide”');
    await guideSearch.clear();
    await page.locator('.portal-help').getByRole('link', { name: 'Users', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'User Directory', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeVisible();
    await account.click();
    await menu.getByRole('button', { name: 'Sign out' }).click();
    const confirmation = page.getByRole('alertdialog', { name: 'Sign out of Portal?' });
    await expect(menu).toBeHidden();
    await expect(confirmation).toHaveAccessibleDescription('Sign in again to continue working in Portal.');
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmation).toBeHidden();
    await expect(account).toBeFocused();
    await expect(page).toHaveURL(/\/help/);

    await account.click();
    await menu.getByRole('button', { name: 'Sign out' }).click();
    await confirmation.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/dashboard?lang=en');
    await expect(page).toHaveURL(/\/login/);
  });
}

for (const [width, scheme] of [[1440, 'light'], [320, 'dark']] as const) {
  test(`account menu keeps long identity bounded at ${width}px in ${scheme} mode`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Use the disposable cross-app fixture.');
    const identity = {
      name: 'Very long workspace test name '.repeat(4).trim(),
      email: `${'test-address-'.repeat(6)}@example.test`,
    };

    await page.setViewportSize({ width, height: 650 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', async (route) => {
      const response = await route.fetch();
      if (response.status() !== 200) return route.fulfill({ response });
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, data: { ...body.data, ...identity } } });
    });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const trigger = page.getByRole('button', { name: 'Account menu' });
    await trigger.click();
    const panel = page.getByRole(width === 1440 ? 'group' : 'dialog', { name: 'Account menu' });
    await expect(panel.getByText(identity.name)).toHaveAttribute('title', identity.name);
    const address = panel.getByText(identity.email);
    await expect(address).toHaveAttribute('title', identity.email);
    await expect(address).toHaveCSS('text-overflow', 'ellipsis');
    expect(await address.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(bounds.width).toBeGreaterThan(246);
    expect(bounds.width).toBeLessThanOrEqual(width === 1440 ? 276 : 304);
    const signOut = panel.getByRole('button', { name: 'Sign out' });
    expect((await signOut.boundingBox())!.height).toBeGreaterThanOrEqual(width === 1440 ? 38 : 44);
    await expect(signOut).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}
