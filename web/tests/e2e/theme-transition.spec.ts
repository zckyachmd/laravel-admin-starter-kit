import { expect, test, type Page } from '@playwright/test';

async function watchRipples(page: Page) {
  await page.addInitScript(() => {
    const original = Element.prototype.animate;
    const ripples: Array<{ paths: string[]; duration: number }> = [];
    Object.defineProperty(window, '__themeRipples', { value: ripples });
    Element.prototype.animate = function (keyframes, options) {
      if (typeof options === 'object' && options.pseudoElement === '::view-transition-new(root)') {
        const paths = (keyframes as PropertyIndexedKeyframes).clipPath as string[];
        ripples.push({ paths, duration: Number(options.duration) });
      }
      return original.call(this, keyframes, options);
    };
  });
  return () => page.evaluate(() => (window as Window & {
    __themeRipples?: Array<{ paths: string[]; duration: number }>;
  }).__themeRipples ?? []);
}

test('reveals either appearance from the clicked point and keyboard center', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  const ripples = await watchRipples(page);
  await page.goto('/?lang=en');
  const dark = page.getByRole('button', { name: 'Switch to dark theme' });
  await expect(dark).toBeVisible();
  const pointer = await dark.boundingBox();
  if (!pointer) throw Error('Appearance trigger is missing');
  await page.mouse.click(Math.round(pointer.x + 5), Math.round(pointer.y + 6));
  await expect.poll(ripples).toHaveLength(1);
  const first = (await ripples())[0];
  expect(first?.paths[0]).toBe(`circle(0px at ${Math.round(pointer.x + 5)}px ${Math.round(pointer.y + 6)}px)`);
  expect(first?.duration).toBe(480);
  await expect(page.locator('html')).not.toHaveClass(/portal-theme-reveal/);

  const light = page.getByRole('button', { name: 'Switch to light theme' });
  const button = await light.boundingBox();
  if (!button) throw Error('Appearance trigger is missing');
  await light.press('Enter');
  await expect.poll(ripples).toHaveLength(2);
  const center = (await ripples())[1]?.paths[0];
  expect(center).toBe(`circle(0px at ${button.x + button.width / 2}px ${button.y + button.height / 2}px)`);
  await expect(dark).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/portal-theme-reveal/);
});

test('reduced-motion changes appearance without opening a View Transition', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  const ripples = await watchRipples(page);
  await page.goto('/?lang=en');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('data-auth-theme', 'dark');
  expect(await ripples()).toEqual([]);
  await expect(page.locator('html')).not.toHaveClass(/portal-theme-reveal/);
});

test('reveals the saved Portal appearance and preserves it on reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('This test requires the disposable cross-app fixture');
  const ripples = await watchRipples(page);
  await page.goto('/?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
  await page.goto('/account?lang=en#account-appearance');
  const save = page.getByRole('button', { name: 'Save preferences' });
  await expect(save).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', 'system');
  expect(await ripples()).toEqual([]);
  await page.locator('input[name=theme][value=dark] + span').click();
  await save.click();
  await expect(page.getByText('Preference saved.', { exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', 'dark');
  await expect.poll(ripples).toHaveLength(1);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-portal-theme', 'dark');
});

test('falls back to the normal switch without a View Transition API', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    Object.defineProperty(document, 'startViewTransition', { value: undefined });
  });
  await page.goto('/?lang=en');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('data-auth-theme', 'dark');
  await expect(page.locator('html')).not.toHaveClass(/portal-theme-reveal/);
});

test('Portal theme unlocks after the reveal, serializes saves and restores the last confirmed theme on failure', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('This test requires the disposable cross-app fixture');
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/, { timeout: 15000 });

  const toggle = page.getByRole('button', { name: 'Switch appearance' });
  await expect(toggle).toBeEnabled();
  const html = page.locator('html');
  const saved = await html.getAttribute('data-portal-theme');
  expect(saved).toMatch(/^(system|light|dark)$/);
  const nextTheme = saved === 'dark' ? 'light' : 'dark';

  const reverseTheme = nextTheme === 'dark' ? 'light' : 'dark';
  const writes: Array<{ locale: string; theme: string }> = [];
  let releaseFirst = () => {};
  let releaseSecond = () => {};
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  const second = new Promise<void>((resolve) => { releaseSecond = resolve; });
  await page.route('**/api/v1/account/preferences', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    const value = route.request().postDataJSON();
    writes.push(value);
    if (writes.length === 1) {
      await first;
      await route.continue();
    } else if (writes.length === 2) {
      await second;
      await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    } else await route.continue();
  });

  try {
    await toggle.click();
    await expect(html).toHaveAttribute('data-portal-theme', nextTheme);
    await expect.poll(() => writes.length).toBe(1);
    await expect(toggle).toBeEnabled();

    await toggle.click();
    await expect(html).toHaveAttribute('data-portal-theme', reverseTheme);
    await expect(toggle).toBeEnabled();
    expect(writes).toHaveLength(1);
    releaseFirst();

    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1]).toEqual({ ...writes[0], theme: reverseTheme });
    await expect(html).toHaveAttribute('data-portal-theme', reverseTheme);
    await expect(toggle).toBeEnabled();
  } finally {
    releaseFirst();
    releaseSecond();
  }

  await expect(html).toHaveAttribute('data-portal-theme', nextTheme);
  await expect(page.getByText('Could not save preferences. Try again.', { exact: true })).toBeVisible();
  await toggle.click();
  await expect.poll(() => writes.length).toBe(3);
  await expect(html).toHaveAttribute('data-portal-theme', reverseTheme);
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(html).toHaveAttribute('data-portal-theme', reverseTheme);
});
