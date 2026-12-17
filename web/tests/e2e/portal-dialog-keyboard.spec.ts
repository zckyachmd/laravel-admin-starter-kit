import { expect, test, type Locator, type Page } from '../cross-app-test';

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

test('mobile command scrolls its results and restores the background position on close', async ({ page, browserName }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const pageHeading = page.locator('.portal-content h1');
  await expect(pageHeading).toHaveText('Dashboard');

  await page.addStyleTag({ content: '.portal-content { min-height: 1400px; }' });
  await page.evaluate(() => window.scrollTo(0, 220));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(220);
  const backgroundTop = (await pageHeading.boundingBox())!.y;

  // The keyboard shortcut lets us open the palette without moving to the topbar first.
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search commands' });
  await expect(dialog.getByRole('combobox')).toBeFocused();
  await showKeyboard(page, 0, 302);
  const results = dialog.locator('.portal-command-results');
  const list = (await results.boundingBox())!;
  await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
  await page.mouse.wheel(0, 110);
  await expect.poll(() => results.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await page.mouse.wheel(0, 900);
  await expect.poll(() => results.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThanOrEqual(1);
  await page.mouse.wheel(0, 900);

  if (browserName === 'chromium') {
    await results.evaluate((node) => { node.scrollTop = 0; });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const x = list.x + list.width / 2;
    const y = list.y + list.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const distance of [8, 24, 40, 60]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - distance }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => results.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    await cdp.detach();
    await results.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  }

  // Exercise touch handling at the list boundary and on its non-scrolling sibling.
  for (const target of [results, dialog.locator('.ui-dialog-header')]) {
    expect(await target.evaluate((node) => {
      const event = (name: string, clientY: number) => {
        const touch = new Event(name, { bubbles: true, cancelable: true });
        Object.defineProperty(touch, 'touches', { value: [{ clientX: 100, clientY }] });
        return touch;
      };
      node.dispatchEvent(event('touchstart', 180));
      return !node.dispatchEvent(event('touchmove', 120));
    })).toBe(true);
  }

  await page.evaluate(() => window.scrollTo(0, 440));
  expect((await pageHeading.boundingBox())!.y).toBeCloseTo(backgroundTop, 0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(220);
  expect((await pageHeading.boundingBox())!.y).toBeCloseTo(backgroundTop, 0);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
});
