import { expect, test } from '../cross-app-test';

test('installed mobile header owns the safe inset and stays at the top without shifting controls', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login?lang=en');
  await page.addStyleTag({ content: `:root {
    --portal-safe-top: 47px; --portal-safe-bottom: 34px;
    --portal-safe-left: 12px; --portal-safe-right: 9px;
  }` });
  await page.getByLabel('Email address or username', { exact: true }).fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const header = page.locator('.portal-topbar');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const pageContent = page.locator('.portal-content');
  const footer = page.locator('.portal-footer');
  await expect(menu).toBeVisible();
  await expect(footer).toBeVisible();
  const originalMenu = await menu.boundingBox();
  const originalContent = await pageContent.boundingBox();
  const originalFooter = await footer.boundingBox();
  expect((await header.boundingBox())!.y).toBe(47);

  // Desktop runners cannot install iOS web apps. Activate the same standalone rules without duplicating their CSS.
  const enabled = await page.evaluate(() => {
    let activated = 0;
    for (const sheet of document.styleSheets) {
      if (sheet.href && new URL(sheet.href, location.href).origin !== location.origin) continue;
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSMediaRule && rule.conditionText.includes('(display-mode: standalone)')) {
          rule.media.mediaText = rule.media.mediaText.replace('(display-mode: standalone)', '(min-width: 0px)');
          activated++;
        }
      }
    }
    return activated;
  });
  expect(enabled).toBeGreaterThan(0);
  await expect(header).toHaveCSS('position', 'sticky');
  await expect(header).toHaveCSS('padding-top', '47px');
  expect(await header.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 102 });
  expect(await menu.boundingBox()).toEqual(originalMenu);
  expect(await pageContent.boundingBox()).toEqual(originalContent);
  expect(await footer.boundingBox()).toEqual(originalFooter);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.addStyleTag({ content: '.portal-content { min-block-size: 1400px; }' });
  await page.evaluate(() => window.scrollTo(0, 220));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(220);
  expect((await header.boundingBox())!.y).toBe(0);
  await menu.click();
  const drawer = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: 'Close menu', exact: true }).click();
  await expect(drawer).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(header).not.toHaveCSS('position', 'sticky');
});
