import { expect, test } from '@playwright/test';

for (const width of [1440, 390]) {
  test(`reuses the page alert slot on Dashboard and Users at ${width}px`, async ({ page, context }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/login?lang=en');
    await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const main = page.getByRole('main');
    const slot = main.locator('[data-slot="portal-page-alerts"]');
    await expect(main.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(slot).toHaveCSS('margin-block-end', '0px');
    expect((await slot.boundingBox())?.height).toBe(0);
    await slot.evaluate(node => { node.setAttribute('data-same-slot', 'true'); });

    async function openUsers() {
      if (width < 768) await page.getByRole('button', { name: 'Menu', exact: true }).click();
      const navigation = width < 768 ? page.getByRole('dialog', { name: 'Menu' }) : page.locator('.portal-sidebar');
      const users = navigation.getByRole('button', { name: 'Users', exact: true });
      if (await users.getAttribute('aria-expanded') !== 'true') await users.click();
      await navigation.getByRole('link', { name: 'User Directory', exact: true }).click();
    }

    // Warm the Users page code before going offline; a cold chunk failure has its own regression.
    const title = main.getByRole('heading', { name: 'User Directory', exact: true });
    await openUsers();
    await expect(title).toBeVisible();
    await page.goBack();
    await expect(main.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

    await context.setOffline(true);
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'You’re offline.' })).toHaveCount(1);
    await expect(slot).toBeEmpty();
    await openUsers();
    await expect(main.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(title).toHaveCount(0);
    await expect(slot).toHaveAttribute('data-same-slot', 'true');

    await context.setOffline(false);
    await expect(page.getByText('Connection restored.')).toBeVisible();
    await openUsers();
    await expect(title).toBeVisible();
    expect(await title.evaluate(node => Boolean(node.closest('main')?.firstElementChild?.matches('[data-slot="portal-page-alerts"]')))).toBe(true);

    await expect(slot).toBeEmpty();
    await expect(slot).toHaveCSS('margin-block-end', '0px');
    expect((await slot.boundingBox())?.height).toBe(0);
  });
}
