import { fixtureId } from '../support/fixture-id';
import { expect, test, type Page } from '../cross-app-test';

async function openDashboard(page: Page, teamCount = 2, name = 'Design studio', teamContext: 'member' | 'global' | 'disabled' = 'member') {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const teams = [{ id: fixtureId(11), name }, { id: fixtureId(12), name: 'Research' }].slice(0, teamCount);
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    await route.fulfill({ response, json: { ...payload, data: {
      ...payload.data, can_use_instance: teamContext === 'disabled' ? undefined : teamContext === 'global', active_team_id: teams[0]?.id ?? null,
      active_team_name: teams[0]?.name ?? null, teams: teamContext === 'disabled' ? undefined : teams,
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
  const panel = page.getByRole('dialog', { name: 'Choose team' });
  await trigger.focus();
  await trigger.press('Enter');
  await expect(panel).toBeVisible();
  const expanded = await trigger.boundingBox();
  const expandedPanel = await panel.boundingBox();
  expect(expanded && expandedPanel && expanded.y - expandedPanel.y - expandedPanel.height).toBeCloseTo(6, 0);
  expect(expanded && expandedPanel && expanded.x - expandedPanel.x).toBeCloseTo(0, 0);
  await expect(panel.getByRole('button', { name: /Design studio/ })).toHaveAttribute('aria-current', 'true');
  await panel.getByRole('heading', { name: 'Choose team' }).press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await trigger.click();
  const collapsed = await trigger.boundingBox();
  const collapsedPanel = await panel.boundingBox();
  expect(collapsed && collapsedPanel && collapsedPanel.x - collapsed.x - collapsed.width).toBeCloseTo(6, 0);
  expect(collapsed && collapsedPanel && collapsed.y + collapsed.height - collapsedPanel.y - collapsedPanel.height).toBeCloseTo(0, 0);
  await panel.getByRole('heading', { name: 'Choose team' }).press('Escape');
  await expect(trigger).toBeFocused();
});

test('mobile switches within one drawer and keeps the previous team when a request fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let attempts = 0;
  let releaseFailure!: () => void;
  const heldFailure = new Promise<void>((resolve) => { releaseFailure = resolve; });
  await page.route('**/api/v1/auth/team', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ team_id: fixtureId(12) });
    if (++attempts === 1) {
      await heldFailure;
      return route.fulfill({ status: 503, json: { message: 'Preview unavailable' } });
    }
    return route.fulfill({ json: { data: { active_team_id: fixtureId(12), active_team_name: 'Research' } } });
  });
  await openDashboard(page);
  const displayMenu = page.getByRole('button', { name: 'Menu', exact: true });
  await displayMenu.click();
  const drawer = page.locator('[data-slot=sheet-content].portal-drawer');
  const trigger = drawer.getByRole('button', { name: 'Switch team: Design studio' });
  await trigger.click();
  const panel = page.getByRole('dialog', { name: 'Choose team' });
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

test('mobile drill down uses one Sheet, returns focus with Escape and honors motion preference', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openDashboard(page);
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  const sheet = page.locator('[data-slot=sheet-content].portal-drawer');
  const trigger = sheet.getByRole('button', { name: 'Switch team: Design studio' });
  await trigger.click();
  const panel = sheet.locator('.team-switch-pane');
  await expect(panel).toHaveCSS('animation-name', 'team-pane-enter');
  await expect(panel).toHaveCSS('animation-duration', '0.14s');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const heading = sheet.getByRole('heading', { name: 'Choose team' });
  await expect(heading).toBeFocused();
  const back = panel.getByRole('button', { name: 'Back to menu' });
  await heading.press('Shift+Tab');
  await expect(back).toBeFocused();
  await expect(back).toHaveCSS('outline-style', 'solid');
  await back.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.click();
  await expect(panel).toHaveCSS('animation-name', 'none');
  await panel.getByRole('button', { name: 'Back to menu' }).click();
  await expect(trigger).toBeFocused();
  await trigger.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(menu).toBeFocused();
});

for (const width of [1440, 390, 320]) {
  test(`workspace card fits and centers its identity at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 760 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const name = 'Design studio and complex visual research workspace';
    await openDashboard(page, 2, name);
    const footer = page.locator('.portal-footer');
    const sidebar = page.locator('.portal-sidebar');
    const sheet = page.locator('[data-slot=sheet-content].portal-drawer');
    const mobile = width < 768;
    const container = mobile ? sheet : sidebar;
    if (mobile) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const trigger = container.getByRole('button', { name: 'Switch team: ' + name });
    const card = container.locator('.portal-shell-team');
    await expect(trigger).toBeVisible();
    await expect(card).not.toContainText('Workspace');
    const label = trigger.locator('.team-switch-name');
    expect(await label.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (mobile) {
      expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await trigger.evaluate(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })).toBe(true);
    }
    expect(await footer.locator('.portal-shell-team').count()).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('team-rest.png'), animations: 'disabled' });
    await trigger.press('Enter');
    const picker = page.getByRole('dialog', { name: 'Choose team' });
    await expect(picker).toBeVisible();
    if (mobile) await expect(page.getByRole('dialog')).toHaveCount(1);
    if (mobile) {
      const back = picker.getByRole('button', { name: 'Back to menu' });
      await expect(back).toHaveCSS('border-top-width', '0px');
      await expect(back).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
    await page.screenshot({ path: testInfo.outputPath('team-open.png'), animations: 'disabled' });
    await picker.getByRole('heading').press('Escape');
    await expect(trigger).toBeFocused();
    if (!mobile) {
      await page.getByRole('button', { name: 'Collapse sidebar' }).click();
      const centers = await sidebar.evaluate((el) => {
        const center = (node: Element | null) => {
          const bounds = node!.getBoundingClientRect();
          return bounds.left + bounds.width / 2;
        };
        return [center(el.querySelector('.team-switch-trigger .portal-team-mark')),
          center(el.querySelector('.portal-nav-item svg')), center(el.querySelector('.portal-shell-brand .portal-mark'))] as const;
      });
      expect(Math.abs(centers[0] - centers[1])).toBeLessThanOrEqual(1);
      expect(Math.abs(centers[0] - centers[2])).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath('team-rail-rest.png'), animations: 'disabled' });
      await trigger.press('Enter');
      await expect(picker).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('team-rail-open.png'), animations: 'disabled' });
    }
  });
}

for (const context of ['global', 'disabled'] as const) {
  test(`workspace area respects ${context} mode`, async ({ page }) => {
    await openDashboard(page, 0, '', context);
    const sidebar = page.locator('.portal-sidebar');
    await expect(sidebar.getByRole('button', { name: /Switch team/ })).toHaveCount(0);
    if (context === 'global') await expect(sidebar.getByRole('group', { name: 'Active team: Application' })).toBeVisible();
    else await expect(sidebar.locator('.portal-shell-team')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'wait' });
  });
}

test.describe('compact touch navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 650 } });

  test('tap moves between navigation and team views within one Sheet', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDashboard(page);
    const menu = page.getByRole('button', { name: 'Menu', exact: true });
    await menu.tap();
    const team = page.getByRole('button', { name: 'Switch team: Design studio' });
    await team.tap();
    const picker = page.getByRole('dialog', { name: 'Choose team' });
    await expect(picker).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const back = picker.getByRole('button', { name: 'Back to menu' });
    expect((await back.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(back).not.toBeFocused();
    await expect(back).toHaveCSS('outline-style', 'none');
    await back.tap();
    await expect(team).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  });
});
