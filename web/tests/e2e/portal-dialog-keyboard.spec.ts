import { expect, test, type Locator, type Page } from '@playwright/test';

async function showKeyboard(page: Page, top: number, height: number) {
  // Emulate Safari's visual viewport moving independently of the CSS layout viewport.
  await page.evaluate(([top, height]) => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      offsetTop: { configurable: true, value: top },
      height: { configurable: true, value: height },
    });
    viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
  }, [top, height]);
  await expect(page.locator('html')).toHaveAttribute('data-dialog-viewport', '');
}

async function expectInViewport(target: Locator, top: number, height: number) {
  await expect.poll(async () => {
    const rect = await target.boundingBox();
    return !!rect && rect.y >= top && rect.y + rect.height <= top + height;
  }).toBe(true);
}

test('mobile keyboard keeps command input, results and close control above the overlay', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);

  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
  await drawer.getByRole('button', { name: 'Search commands', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Search commands' });
  const input = search.getByRole('combobox');
  await expect(input).toBeFocused();

  const initialTop = (await search.boundingBox())!.y;
  expect(initialTop).toBeLessThan(65);
  await showKeyboard(page, 0, 302);
  await expectInViewport(search, 0, 302);
  expect((await search.boundingBox())!.y).toBe(initialTop);
  const results = search.locator('.portal-command-results');
  expect(await results.evaluate((list) => {
    list.scrollTop = list.scrollHeight;
    return list.scrollTop;
  })).toBeGreaterThan(0);
  expect((await search.boundingBox())!.y).toBe(initialTop);
  expect(await search.evaluate((dialog) => dialog.scrollTop)).toBe(0);

  await showKeyboard(page, 96, 302);
  await expectInViewport(search, 96, 302);
  await expectInViewport(input, 96, 302);
  await expectInViewport(search.getByRole('button', { name: 'Close', exact: true }), 96, 302);
  await input.fill('Instance Settings');
  await expectInViewport(search.getByRole('option').first(), 96, 302);
  await expect.poll(() => search.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(menu).toBeFocused();

  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, 'offsetTop');
    Reflect.deleteProperty(viewport, 'height');
    viewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('html')).not.toHaveAttribute('data-dialog-viewport');

  await page.goto('/settings?lang=en');
  await page.getByRole('switch', { name: 'Custom role assignments', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Review changes' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Confirm settings changes' });
  const field = confirmation.getByLabel('Confirm your current password');
  await field.focus();
  await showKeyboard(page, 140, 208);
  await expectInViewport(confirmation, 140, 208);
  await expectInViewport(field, 140, 208);
  await expect(field).toBeFocused();
  await expect.poll(() => confirmation.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0);
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirmation).toBeHidden();
});
