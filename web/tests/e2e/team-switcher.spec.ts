import { expect, test, type Page } from '@playwright/test';

async function openDashboard(page: Page, teamCount = 2) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const teams = [{ id: 11, name: 'Design studio' }, { id: 12, name: 'Research' }].slice(0, teamCount);
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    await route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, can_use_instance: false, active_team_id: teams[0]?.id ?? null,
      active_team_name: teams[0]?.name ?? null, teams,
    } } });
  });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test('team panel stays anchored to the expanded and collapsed rail and restores keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 753 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDashboard(page);
  const trigger = page.getByRole('button', { name: 'Switch team: Design studio' });
  const panel = page.getByRole('dialog', { name: 'Switch team' });
  await trigger.focus();
  await trigger.press('Enter');
  await expect(panel).toBeVisible();
  const expanded = await trigger.boundingBox();
  const expandedPanel = await panel.boundingBox();
  expect(expanded && expandedPanel && expanded.y - expandedPanel.y - expandedPanel.height).toBeCloseTo(5, 0);
  expect(expanded && expandedPanel && expanded.x - expandedPanel.x).toBeCloseTo(0, 0);
  await expect(panel.getByRole('button', { name: /Design studio/ })).toHaveAttribute('aria-current', 'true');
  await panel.getByRole('heading', { name: 'Switch team' }).press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await trigger.click();
  const collapsed = await trigger.boundingBox();
  const collapsedPanel = await panel.boundingBox();
  expect(collapsed && collapsedPanel && collapsedPanel.x - collapsed.x - collapsed.width).toBeCloseTo(5, 0);
  expect(collapsed && collapsedPanel && collapsed.y + collapsed.height - collapsedPanel.y - collapsedPanel.height).toBeCloseTo(0, 0);
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(trigger).toBeFocused();
});

test('mobile switches within one drawer and keeps the previous team when a request fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let attempts = 0;
  await page.route('**/api/v1/auth/team', (route) => {
    expect(route.request().postDataJSON()).toEqual({ team_id: 12 });
    if (++attempts === 1) return route.fulfill({ status: 503, json: { message: 'Preview unavailable' } });
    return route.fulfill({ json: { data: { active_team_id: 12, active_team_name: 'Research' } } });
  });
  await openDashboard(page);
  const displayMenu = page.getByRole('button', { name: 'Menu', exact: true });
  await displayMenu.click();
  const drawer = page.locator('dialog.portal-drawer');
  const trigger = drawer.getByRole('button', { name: 'Switch team: Design studio' });
  await trigger.click();
  const panel = drawer.getByRole('dialog', { name: 'Switch team' });
  await expect(panel).toBeVisible();
  await expect(drawer.getByRole('navigation')).not.toBeVisible();
  const bounds = await drawer.boundingBox();
  expect(await panel.boundingBox()).toEqual(bounds);
  await panel.getByRole('button', { name: 'Back to menu' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await panel.getByRole('button', { name: 'Research' }).click();
  await expect(drawer.getByText('Couldn’t switch teams')).toBeVisible();
  await expect(panel.getByRole('button', { name: /Design studio/ })).toHaveAttribute('aria-current', 'true');
  await drawer.getByRole('button', { name: 'Try again' }).click();
  await expect(drawer).not.toBeVisible();
  await expect(displayMenu).toBeFocused();
  await expect(page.getByText('Team switched')).toBeVisible();
  await displayMenu.click();
  await expect(drawer.getByRole('button', { name: 'Switch team: Research' })).toBeVisible();
});

for (const count of [0, 1]) {
  test(`no dead switch control when ${count} team is available`, async ({ page }) => {
    await openDashboard(page, count);
    await expect(page.getByRole('button', { name: /Switch team/ })).toHaveCount(0);
    if (count) await expect(page.getByRole('group', { name: 'Active team: Design studio' })).toBeVisible();
    else await expect(page.locator('.portal-shell-team')).toHaveCount(0);
  });
}
