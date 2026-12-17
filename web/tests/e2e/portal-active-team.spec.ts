import { expect, test } from '../cross-app-test';

test('the real active team stays in the desktop, collapsed and mobile sidebar footer', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username', { exact: true }).fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const desktopTeam = page.locator('.portal-sidebar').getByRole('group', { name: 'Active team: Default team' });
  await expect(desktopTeam.getByText('Default team')).toBeVisible();
  await expect(desktopTeam.getByRole('button')).toHaveCount(0);
  const teamRow = page.locator('.portal-sidebar .portal-shell-team');
  const footer = page.getByRole('contentinfo');
  const left = (await teamRow.boundingBox())!;
  const right = (await footer.boundingBox())!;
  expect(right.height).toBe(36);
  expect(left.y).toBeCloseTo(right.y, 0);
  expect(left.y + left.height).toBeCloseTo(right.y + right.height, 0);
  const centerY = (box: { y: number; height: number }) => box.y + box.height / 2;
  await expect(footer.getByText('V. 1.2.3-qa.1', { exact: true })).toBeVisible();
  const support = (await footer.getByRole('status').boundingBox())!;
  expect(centerY((await desktopTeam.locator('.portal-team-mark').boundingBox())!)).toBeCloseTo(centerY(support), 0);
  expect(centerY((await desktopTeam.getByText('Default team').boundingBox())!)).toBeCloseTo(centerY(support), 0);
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(desktopTeam.locator('.portal-team-mark')).toBeVisible();
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');
  const rail = (await page.locator('.portal-sidebar').boundingBox())!;
  const icon = (await desktopTeam.locator('.portal-team-mark').boundingBox())!;
  expect(icon.x + icon.width / 2).toBeCloseTo(rail.x + rail.width / 2, 0);
  expect(centerY(icon)).toBeCloseTo(centerY(support), 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(footer).toHaveCSS('height', '44px');
  await expect(footer.getByText('V. 1.2.3-qa.1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('group', { name: 'Active team: Default team' })).toBeVisible();
});
