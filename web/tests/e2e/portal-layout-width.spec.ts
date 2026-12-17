import { expect, test, type Page } from '../cross-app-test';

type Box = NonNullable<Awaited<ReturnType<ReturnType<Page['locator']>['boundingBox']>>>;

async function box(page: Page, selector: string): Promise<Box> {
  const actual = await page.locator(selector).boundingBox();
  if (!actual) throw new Error(`No visible box for ${selector}`);
  return actual;
}

async function geometry(page: Page) {
  return Promise.all(['.auth-card', '.auth-body', '[name=identifier]', 'button[type=submit]']
    .map((selector) => box(page, selector)));
}

function sameBand(actual: Box, container: Box) {
  expect(actual.x).toBeCloseTo(container.x, 0);
  expect(actual.width).toBeCloseTo(container.width, 0);
}

for (const width of [1440, 390, 320]) {
  test(`Auth header/footer span the viewport and EN/ID login stays put at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/auth/capabilities', (route) => route.fulfill({
      json: { data: { portal_prefix: '', password_recovery: 'email', remember_session: true, passkey_sign_in: true } },
    }));
    await page.goto('/login?lang=en');
    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
    const font = (selector: string) => page.locator(selector).evaluate((node) => getComputedStyle(node).fontFamily);
    const enFont = await font('h1');
    expect(await font('[name=identifier]')).toBe(enFont);
    const before = await geometry(page);

    await page.getByRole('button', { name: 'Language: English' }).click();
    await page.getByRole('button', { name: 'Bahasa Indonesia', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Masuk ke akun' })).toBeVisible();
    const after = await geometry(page);
    for (let i = 0; i < before.length; i++) {
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(after[i]?.[key]).toBeCloseTo(before[i]?.[key] ?? 0, 0);
      }
    }
    expect(await font('h1')).toBe(enFont);
    expect(await font('[name=identifier]')).toBe(enFont);
    const auth = await box(page, '.auth');
    sameBand(await box(page, '.auth-header'), auth);
    sameBand(await box(page, '.auth-footer'), auth);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await page.getByRole('link', { name: 'Lupa kata sandi?' }).click();
    await expect(page.getByRole('heading', { name: 'Lupa kata sandi?' })).toBeVisible();
    sameBand(await box(page, '.auth-header'), auth);
    sameBand(await box(page, '.auth-footer'), auth);
  });
}

test('the Portal header and footer span the content area without overlapping the sidebar', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm --prefix web run test:e2e.');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\?.*)?$/);
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const workspace = await box(page, '.portal-workspace-body');
    const band = await page.locator('.portal-workspace-body').evaluate((node) => {
      const outer = node.getBoundingClientRect();
      return { x: outer.x + node.clientLeft, y: outer.y, width: node.clientWidth, height: outer.height };
    });
    sameBand(await box(page, '.portal-topbar'), band);
    const footer = await box(page, '.portal-footer');
    sameBand(footer, band);
    const copyright = await box(page, '.portal-footer-copyright');
    const actions = await box(page, '.portal-footer-actions');
    await expect(page.locator('.portal-footer-actions')).toHaveCSS('column-gap', '8px');
    expect(copyright.x + copyright.width).toBeLessThan(actions.x);
    expect(copyright.y + copyright.height / 2).toBeCloseTo(actions.y + actions.height / 2, 0);
    expect(footer.height).toBe(width < 768 ? 44 : 36);
    const card = page.locator('.dashboard-overview-card').first();
    await expect(card).toHaveCSS('border-radius', '20px');
    const hasDesktopInset = width >= 1024;
    expect(workspace.y).toBe(hasDesktopInset ? 12 : 0);
    if (width < 768) {
      expect(workspace.width).toBe(width);
      await expect(page.locator('.portal-workspace-body')).toHaveCSS('box-shadow', 'none');
    }
    const cardBoxes = await page.locator('.dashboard-overview-card').evaluateAll(
      (cards) => cards.map((element) => {
        const { width, top } = element.getBoundingClientRect();
        return { width, top };
      }),
    );
    expect(cardBoxes).toHaveLength(2);
    const [primary, companion] = cardBoxes;
    if (width === 1440) {
      await expect(page.locator('.portal-workspace-body')).toHaveCSS('box-shadow', 'none');
      await expect(page.locator('.portal-workspace-body')).toHaveCSS('border-top-width', '0px');
      await expect(card).not.toHaveCSS('box-shadow', 'none');
      const surfaces = await page.locator('.portal-workspace').evaluate((shell) => {
        const frame = shell.querySelector('.portal-workspace-body')!;
        return [getComputedStyle(shell).backgroundColor, getComputedStyle(frame).backgroundColor];
      });
      expect(surfaces[0]).not.toBe(surfaces[1]);
      expect(primary!.width / companion!.width).toBeCloseTo(1.5, 1);
    }
    if (width <= 390) {
      expect(primary!.top).toBeLessThan(companion!.top);
      expect(primary!.width).toBeCloseTo(companion!.width, 0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Instance Settings', exact: true }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '31.875px');
  const settings = page.getByRole('region', { name: 'Instance Settings' });
  await expect(settings).not.toHaveCSS('box-shadow', 'none');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(settings).toHaveCSS('box-shadow', 'none');
});
