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

test('mobile command fits, help reloads, and the footer links to service status', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await signIn(page);
  await page.getByRole('button', { name: 'Search commands' }).click();
  const search = page.getByRole('dialog', { name: 'Search commands' });
  await search.getByRole('combobox').fill('not available');
  await expect(search.getByText(/No results/)).toBeVisible();
  const rect = await search.boundingBox();
  expect(rect?.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(320);
  await (await expectCenteredClose(search, 'Close', 44)).click();
  await expect(search).toBeHidden();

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
