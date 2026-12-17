import { expect, test } from '../cross-app-test';

test('the real active team stays in its own desktop, collapsed and mobile sidebar section', async ({ page }) => {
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
  const footerBottom = right.y + right.height;
  const desktopClearance = footerBottom - (left.y + left.height);
  expect(desktopClearance).toBeGreaterThanOrEqual(12);
  type Box = { y: number; height: number };
  const centerY = ({ y, height }: Box) => y + height / 2;
  const expectVerticallyCentered = (inner: Box, outer: Box) => {
    expect(Math.abs(centerY(inner) - centerY(outer))).toBeLessThanOrEqual(1);
  };
  await expect(footer.getByText('V. 1.2.3-qa.1', { exact: true })).toBeVisible();
  const support = (await footer.getByRole('status').boundingBox())!;
  expectVerticallyCentered(support, right);
  expectVerticallyCentered((await desktopTeam.locator('.portal-team-mark').boundingBox())!, left);
  expectVerticallyCentered((await desktopTeam.getByText('Default team').boundingBox())!, left);
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(desktopTeam.locator('.portal-team-mark')).toBeVisible();
  await expect(page.locator('.portal-sidebar')).toHaveCSS('width', '56px');
  const rail = (await page.locator('.portal-sidebar').boundingBox())!;
  const icon = (await desktopTeam.locator('.portal-team-mark').boundingBox())!;
  expect(icon.x + icon.width / 2).toBeCloseTo(rail.x + rail.width / 2, 0);
  const collapsedTeam = (await teamRow.boundingBox())!;
  expectVerticallyCentered(icon, collapsedTeam);
  expect(footerBottom - (collapsedTeam.y + collapsedTeam.height)).toBeCloseTo(desktopClearance, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(footer).toHaveCSS('height', '44px');
  await expect(footer.getByText('V. 1.2.3-qa.1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('group', { name: 'Active team: Default team' })).toBeVisible();
});
