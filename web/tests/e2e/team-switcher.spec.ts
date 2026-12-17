import { expect, test, type Page } from '../cross-app-test';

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
  const panel = page.getByRole('dialog', { name: 'Workspace' });
  await trigger.focus();
  await trigger.press('Enter');
  await expect(panel).toBeVisible();
  const expanded = await trigger.boundingBox();
  const expandedPanel = await panel.boundingBox();
  expect(expanded && expandedPanel && expanded.y - expandedPanel.y - expandedPanel.height).toBeCloseTo(6, 0);
  expect(expanded && expandedPanel && expanded.x - expandedPanel.x).toBeCloseTo(0, 0);
  await expect(panel.getByRole('button', { name: /Design studio/ })).toHaveAttribute('aria-current', 'true');
  await panel.getByRole('heading', { name: 'Workspace' }).press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await trigger.click();
  const collapsed = await trigger.boundingBox();
  const collapsedPanel = await panel.boundingBox();
  expect(collapsed && collapsedPanel && collapsedPanel.x - collapsed.x - collapsed.width).toBeCloseTo(6, 0);
  expect(collapsed && collapsedPanel && collapsed.y + collapsed.height - collapsedPanel.y - collapsedPanel.height).toBeCloseTo(0, 0);
  await panel.getByRole('heading', { name: 'Workspace' }).press('Escape');
  await expect(trigger).toBeFocused();
});

test('mobile switches within one drawer and keeps the previous team when a request fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let attempts = 0;
  let releaseFailure!: () => void;
  const heldFailure = new Promise<void>((resolve) => { releaseFailure = resolve; });
  await page.route('**/api/v1/auth/team', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ team_id: 12 });
    if (++attempts === 1) {
      await heldFailure;
      return route.fulfill({ status: 503, json: { message: 'Preview unavailable' } });
    }
    return route.fulfill({ json: { data: { active_team_id: 12, active_team_name: 'Research' } } });
  });
  await openDashboard(page);
  const displayMenu = page.getByRole('button', { name: 'Menu', exact: true });
  await displayMenu.click();
  const drawer = page.locator('dialog.portal-drawer');
  const trigger = drawer.getByRole('button', { name: 'Switch team: Design studio' });
  await trigger.click();
  const panel = drawer.getByRole('dialog', { name: 'Workspace' });
  await expect(panel).toBeVisible();
  await expect(drawer.getByRole('navigation')).not.toBeVisible();
  const bounds = await drawer.boundingBox();
  expect(await panel.boundingBox()).toEqual(bounds);
  await panel.getByRole('button', { name: 'Back to menu' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  const research = panel.getByRole('button', { name: /Research/ });
  const researchBounds = await research.boundingBox();
  await research.click();
  try {
    await expect(research).toContainText('Switching…');
    expect(await research.boundingBox()).toEqual(researchBounds);
    await expect(panel.getByRole('button', { name: /Design studio/ })).toHaveAttribute('aria-current', 'true');
  } finally {
    releaseFailure();
  }
  await expect(drawer.getByText('Couldn’t switch workspace')).toBeVisible();
  expect(await research.boundingBox()).toEqual(researchBounds);
  await expect(panel.getByRole('button', { name: /Design studio/ })).toHaveAttribute('aria-current', 'true');
  await drawer.getByRole('button', { name: 'Try again' }).click();
  await expect(drawer).not.toBeVisible();
  await expect(displayMenu).toBeFocused();
  await expect(page.getByText('Workspace switched')).toBeVisible();
  await displayMenu.click();
  await expect(drawer.getByRole('button', { name: 'Switch team: Research' })).toBeVisible();
});

for (const count of [0, 1]) {
  test(`no dead switch control when ${count} team is available`, async ({ page }) => {
    await openDashboard(page, count);
    await expect(page.getByRole('button', { name: /Switch team/ })).toHaveCount(0);
    if (count) await expect(page.getByRole('group', { name: 'Active team: Design studio' })).toBeVisible();
    else await expect(page.locator('.portal-shell-team')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'wait' });
  });
}

test('drawer motion is short and reversible, and reduced motion skips both animations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openDashboard(page);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const drawer = page.locator('dialog.portal-drawer');
  const trigger = drawer.getByRole('button', { name: 'Switch team: Design studio' });
  const panel = drawer.locator('.team-switch-panel');
  await trigger.click();
  await expect(panel).toHaveCSS('animation-name', 'team-switch-enter');
  await expect(panel).toHaveCSS('animation-duration', '0.14s');
  const back = panel.getByRole('button', { name: 'Back to menu' });
  const exit = await back.evaluate(async (button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a Back button');
    button.click();
    await new Promise(requestAnimationFrame);
    const panel = button.closest<HTMLElement>('.team-switch-panel');
    return panel ? {
      animation: getComputedStyle(panel).animationName,
      duration: getComputedStyle(panel).animationDuration,
      inert: panel.inert,
      focusRestored: document.activeElement?.getAttribute('aria-label')?.startsWith('Switch team:'),
    } : null;
  });
  expect(exit).toEqual({ animation: 'team-switch-exit', duration: '0.12s', inert: true, focusRestored: true });
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.click();
  await expect(panel).toHaveCSS('animation-name', 'none');
  await back.click();
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
