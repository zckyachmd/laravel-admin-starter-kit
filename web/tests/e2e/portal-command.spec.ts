import { expect, test, type Locator, type Page } from '@playwright/test';

const password = process.env.CROSS_APP_FIXTURE_PASSWORD;

async function signIn(page: Page) {
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
}

async function expectCenteredClose(dialog: Locator, label: string, size: number) {
  const close = dialog.getByRole('button', { name: label, exact: true });
  const measure = await close.evaluate((button) => {
    const icon = button.querySelector('svg')!.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    return {
      width: target.width, height: target.height,
      dx: icon.x + icon.width / 2 - (target.x + target.width / 2),
      dy: icon.y + icon.height / 2 - (target.y + target.height / 2),
    };
  });
  expect(measure.width).toBeCloseTo(size, 2);
  expect(measure.height).toBeCloseTo(size, 2);
  expect(measure.dx).toBeCloseTo(0, 0);
  expect(measure.dy).toBeCloseTo(0, 0);
  return close;
}

test('command opens by keyboard, shows a real breadcrumb, and recovers from no matches', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const trigger = page.getByRole('button', { name: 'Search commands' });
  await expect(trigger).toBeVisible();
  if (process.env.PORTAL_COMMAND_CAPTURE_DIR) {
    await page.screenshot({ path: `${process.env.PORTAL_COMMAND_CAPTURE_DIR}/portal-search-desktop.png`, animations: 'disabled' });
  }
  await trigger.focus();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search commands' });
  const input = dialog.getByRole('combobox');
  await expect(dialog.locator('.portal-command-hints')).toContainText('Esc');
  await expect(dialog.getByRole('option', { name: /Role access/ }).locator('.portal-command-result-icon svg')).toHaveClass(/lucide-shield-check/);

  await expect(input).toBeFocused();
  const close = await expectCenteredClose(dialog, 'Close', 36);
  const idleBackground = await close.evaluate((node) => getComputedStyle(node).backgroundColor);
  await close.hover();
  await expect(close).not.toHaveCSS('background-color', idleBackground);
  await input.fill('tagihan');
  await expect(dialog.getByText('No results for “tagihan”')).toBeVisible();
  await expect(dialog.getByText('Try opening')).toBeVisible();
  await dialog.getByRole('button', { name: 'Clear search' }).click();
  await expect(input).toBeEmpty();
  await expect(input).toBeFocused();
  await input.fill('role access');
  const role = dialog.getByRole('option', { name: /Role access/ });
  await expect(role).toContainText('Administration');
  await expect(role).toContainText('Users');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole('combobox').fill('role access');
  await expect(role).toBeVisible();
  await dialog.getByRole('combobox').press('Enter');
  await expect(page).toHaveURL(/\/users\?lang=en#users-roles$/);
  await expect(page.locator('#users-roles')).toBeFocused();
});

for (const width of [320, 390]) test(`mobile command opens from the drawer, fits and restores focus at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 760 });
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Search commands', exact: true })).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(drawer.getByRole('button', { name: 'Search commands', exact: true })).toBeVisible();
  if (width === 390 && process.env.PORTAL_COMMAND_CAPTURE_DIR) {
    await page.screenshot({ path: `${process.env.PORTAL_COMMAND_CAPTURE_DIR}/portal-search-mobile.png`, animations: 'disabled' });
  }
  await drawer.getByRole('button', { name: 'Search commands', exact: true }).click();
  await expect(drawer).toBeHidden();
  const search = page.getByRole('dialog', { name: 'Search commands' });
  await search.getByRole('combobox').fill('not available');
  await expect(search.getByText(/No results/)).toBeVisible();
  const rect = await search.boundingBox();
  expect(rect?.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(width);
  await (await expectCenteredClose(search, 'Close', 44)).click();
  await expect(search).toBeHidden();
  await expect(menu).toBeFocused();

  const account = page.getByRole('button', { name: 'Account menu' });
  await account.click();
  const sheet = page.getByRole('dialog', { name: 'Account menu' });
  await expect(sheet).toHaveAttribute('data-placement', 'sheet');
  await page.keyboard.press('Control+k');
  await expect(search).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(account).toBeFocused();
  await account.click();
  await sheet.getByRole('link', { name: 'Help', exact: true }).click();
  await expect(page).toHaveURL(/\/help\?lang=en$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeVisible();
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link')).toHaveCount(1);
  await expect(footer.getByRole('button')).toHaveCount(0);
  await expect(footer.getByText(/version/i)).toHaveCount(0);
  await footer.getByRole('link', { name: 'Service status' }).click();
  await expect(page).toHaveURL(/\/diagnostics\?lang=en$/);
});
