import { expect, test } from '../cross-app-test';

test('one palette drives Auth, workspace, dashboard and shared Dialog in both schemes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');

  // Substitute a small root palette without changing any component CSS.
  const palette = `:root {
    --primary: light-dark(rgb(12 82 61), rgb(159 228 196));
    --panel: light-dark(rgb(243 248 238), rgb(31 43 37));
    --workspace-panel: light-dark(rgb(241 245 246), rgb(28 37 41));
    --auth-hero-background: linear-gradient(rgb(13 51 48), rgb(19 75 70));
    --dashboard-hero-background: linear-gradient(rgb(22 65 50), rgb(40 89 69));
  }`;
  await page.addStyleTag({ content: palette });

  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(signIn).toHaveCSS('background-color', 'rgb(12, 82, 61)');
  await expect(page.locator('.auth-body')).toHaveCSS('background-color', 'rgb(243, 248, 238)');
  await expect(page.locator('.auth-intro')).toHaveCSS('background-image', /13, 51, 48/);

  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('This test requires the disposable cross-app fixture');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await signIn.click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/, { timeout: 15000 });
  await expect(page.locator('.dashboard-hero')).toHaveCSS('background-image', /22, 65, 50/);
  await expect(page.locator('.dashboard-overview-card').first()).toHaveCSS('background-color', 'rgb(241, 245, 246)');

  await page.getByRole('button', { name: 'Search commands' }).click();
  const search = page.getByRole('dialog', { name: 'Search commands' });
  await expect(search).toHaveCSS('background-color', 'rgb(243, 248, 238)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(search).toHaveCSS('background-color', 'rgb(31, 43, 37)');
  await search.getByRole('combobox').press('Escape');
  await expect(search).toBeHidden();
});
