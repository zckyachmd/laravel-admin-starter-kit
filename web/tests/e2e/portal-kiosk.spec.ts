import { expect, test, type Page } from '../cross-app-test';

async function signIn(page: Page) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
}

test('kiosk shortcut enters browser fullscreen and restores chrome and focus', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const prior = page.getByRole('button', { name: 'Search commands' });
  const main = page.getByRole('main');
  const chrome = page.getByRole('contentinfo');
  await prior.focus();
  await page.keyboard.press('f');
  await expect(chrome).toBeVisible();
  await page.keyboard.press('Alt+Shift+KeyK');
  await expect(main).toBeFocused();
  await expect(main.getByRole('button', { name: /Exit (full screen|focus mode)/ })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
  await expect(chrome).toBeHidden();
  await expect(page.getByRole('navigation', { name: /navigation/i })).toBeHidden();
  await expect(page.getByRole('main')).toBeVisible();
  await page.keyboard.press('Alt+Shift+KeyK');
  await expect(prior).toBeFocused();
  await page.keyboard.press('Alt+Shift+KeyK');
  await expect(main).toBeFocused();
  await expect(main.getByRole('button', { name: /Exit (full screen|focus mode)/ })).toHaveCount(0);
  await page.evaluate(() => document.exitFullscreen());
  await expect(prior).toBeFocused();
  await expect(chrome).toBeVisible();
});

test('fallback stays usable on mobile and respects editing and an open dialog', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { configurable: true, get: () => false });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await signIn(page);
  const exit = page.getByRole('button', { name: 'Exit focus mode' });
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await page.getByRole('dialog', { name: 'Menu', exact: true }).getByRole('button', { name: 'Search commands' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search commands' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Alt+Shift+KeyK');
  await expect(exit).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close', exact: true }).focus();
  await page.keyboard.press('Alt+Shift+KeyK');
  await expect(exit).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
  await page.keyboard.press('Alt+Shift+KeyK');
  await expect(exit).toBeFocused();
  const box = await exit.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await page.evaluate(() => {
    const input = document.createElement('input');
    document.querySelector('main')?.append(input);
    input.focus();
  });
  await page.keyboard.press('Alt+Shift+KeyK');
  await page.keyboard.press('Escape');
  await expect(exit).toBeVisible();
  await exit.focus();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
});
