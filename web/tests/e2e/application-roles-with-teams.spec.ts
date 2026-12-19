import { expect, test } from '../cross-app-test';
import { approveRoleReview } from '../support/role-review';

test.use({ teamWorkspaceFixture: true });

test('the Super Admin can open and edit App Roles in Application with Teams enabled', async ({ page }, info) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD!;
  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Roles', exact: true }).click();
  await expect(page).toHaveURL(/\/roles$/);
  const roles = page.getByRole('region', { name: 'Role definitions' });
  await expect(roles.getByRole('button', { name: 'Super Admin', exact: true })).toBeVisible();
  await expect(roles.getByRole('link', { name: 'Edit role: super-admin', exact: true })).toHaveCount(0);
  await roles.getByRole('link', { name: 'Create role' }).click();
  const dialog = page.getByRole('region', { name: /^(Create|Edit) role$/ });
  await dialog.getByLabel('Role name').fill('application-reviewer');
  await dialog.getByRole('checkbox', { name: 'View users', exact: true }).check();
  await (await approveRoleReview(page, 'create', password)).getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);
  await roles.getByRole('link', { name: 'Edit role: application-reviewer' }).click();
  await expect(dialog.getByLabel('Role name')).toHaveValue('application-reviewer');
  await dialog.getByLabel('Role name').fill('app-reviewer-updated');
  await (await approveRoleReview(page, 'edit', password)).getByRole('button', { name: 'Save role' }).click();
  await expect(roles.getByRole('link', { name: 'Edit role: app-reviewer-updated' })).toBeVisible();
  await roles.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: info.outputPath('application-role-index.png') });

  // Browsing a catalogue is not the global workspace action.
  let workspaceWrites = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === '/api/v1/auth/team') workspaceWrites++;
  });
  await page.getByRole('button', { name: 'Team roles', exact: true }).click();
  await expect(page).toHaveURL(/tab=team/);
  await expect(page.getByText('Workspace stays the same.')).toBeVisible();
  await expect(roles.getByRole('button', { name: 'Team Admin', exact: true })).toBeVisible();
  await expect(roles.getByRole('button', { name: 'app-reviewer-updated', exact: true })).toHaveCount(0);
  await expect(roles.getByRole('link', { name: 'Open members' })).toHaveCount(0);
  await expect(roles.getByText('Permission details', { exact: true })).toHaveCount(0);
  await expect(roles.getByText('Role type', { exact: true })).toHaveCount(0);
  await expect(roles.getByRole('heading', { name: /^(Built-in|Custom)$/ })).toHaveCount(0);
  await roles.getByRole('button', { name: 'Choose a team' }).click();
  await page.getByRole('combobox', { name: 'Find a team' }).fill('Default');
  await expect(page.getByRole('option', { name: 'Default team' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Other Fixture Team' })).toHaveCount(0);
  await page.getByRole('option', { name: 'Default team' }).click();
  await expect(page.getByRole('button', { name: 'Choose a team' })).toBeFocused();
  await expect(page).toHaveURL((url) => url.searchParams.get('tab') === 'team' && !!url.searchParams.get('team'));
  const teamUrl = page.url();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Team roles', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const headingBox = await roles.getByRole('heading', { name: 'Roles', exact: true }).boundingBox();
  const createBox = await roles.getByRole('link', { name: 'Create role' }).boundingBox();
  const pickerBox = await roles.getByRole('button', { name: 'Choose a team' }).boundingBox();
  expect(pickerBox!.x).toBeGreaterThan(headingBox!.x);
  expect(pickerBox!.x + pickerBox!.width).toBeLessThan(createBox!.x);
  expect(pickerBox!.y).toBeCloseTo(createBox!.y, 0);
  await expect(roles.getByRole('heading', { name: 'Role list' })).toBeVisible();
  const teamAdmin = roles.getByRole('region', { name: 'Team Admin', exact: true });
  await expect(teamAdmin.getByText('Invite members', { exact: true })).toBeVisible();
  for (const permission of ['End user sessions', 'Assist with sign-in recovery', 'Resend verification email']) {
    await expect(teamAdmin.getByText(permission, { exact: true })).toHaveCount(0);
  }
  const catalogueRail = (await roles.locator('.roles-catalogue-list').boundingBox())!;
  expect(catalogueRail.height).toBeLessThan((await teamAdmin.boundingBox())!.height);
  const teamAdminChoice = roles.getByRole('button', { name: 'Team Admin', exact: true });
  const rosterChoice = roles.getByRole('button', { name: 'fixture-roster-reader', exact: true });
  await rosterChoice.hover();
  await expect(rosterChoice).toHaveAttribute('aria-pressed', 'false');
  await expect(rosterChoice).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await rosterChoice.click();
  await expect(rosterChoice).toHaveAttribute('aria-pressed', 'true');
  await expect(rosterChoice.locator('svg')).toHaveCount(1);
  const detailHeader = roles.getByRole('region', { name: 'fixture-roster-reader', exact: true }).locator('header');
  await expect(detailHeader.locator('.roles-detail-meta')).toHaveText('Team role · Default team · 3 permissions');
  await expect(teamAdminChoice).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => rosterChoice.evaluate((el) => getComputedStyle(el, '::after').opacity)).toBe('1');
  await expect.poll(() => teamAdminChoice.evaluate((el) => getComputedStyle(el, '::after').opacity)).toBe('0');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await rosterChoice.evaluate((el) => getComputedStyle(el, '::after').transitionDuration)).toBe('0s');
  await expect(roles.getByRole('link', { name: 'Edit role: fixture-roster-reader' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('team-role-index.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: info.outputPath('team-role-index-dark.png'), animations: 'disabled' });
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.getByRole('button', { name: 'Switch team: Application' })).toBeVisible();
  await page.getByRole('button', { name: 'Application roles', exact: true }).click();
  await expect(roles.getByRole('button', { name: 'app-reviewer-updated', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/tab=application/);
  await page.goBack();
  await expect(page).toHaveURL(teamUrl);
  await expect(roles.getByRole('button', { name: 'Team Admin', exact: true })).toBeVisible();
  await roles.getByRole('button', { name: 'fixture-roster-reader', exact: true }).click();
  await roles.getByRole('link', { name: 'Edit role: fixture-roster-reader' }).click();
  await expect(dialog.getByLabel('Role name')).toHaveValue('fixture-roster-reader');
  await expect(page).toHaveURL((url) => /\/roles\/\d+\/edit$/.test(url.pathname) && url.searchParams.get('tab') === 'team');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Team roles', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await roles.getByRole('link', { name: 'Create role' }).click();
  await dialog.getByLabel('Role name').fill('team-browser-qa');
  await dialog.getByRole('checkbox', { name: 'View users', exact: true }).check();
  await (await approveRoleReview(page, 'create', password)).getByRole('button', { name: 'Save role' }).click();
  await roles.getByRole('link', { name: 'Edit role: team-browser-qa' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'View users', exact: true })).toBeChecked();
  await dialog.getByLabel('Role name').fill('team-browser-qa-updated');
  await dialog.getByRole('checkbox', { name: 'Invite members', exact: true }).check();
  await (await approveRoleReview(page, 'edit', password)).getByRole('button', { name: 'Save role' }).click();
  const updated = roles.getByRole('link', { name: 'Edit role: team-browser-qa-updated' });
  await expect(updated).toBeVisible();
  await page.reload();
  await expect(updated).toBeVisible();
  await expect(roles.getByRole('region', { name: 'team-browser-qa-updated' }).getByText('Invite members', { exact: true })).toBeVisible();

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: width === 320 ? 696 : 844 });
    const rolesHeading = (await roles.getByRole('heading', { name: 'Roles', exact: true }).boundingBox())!;
    const createLink = (await roles.getByRole('link', { name: 'Create role' }).boundingBox())!;
    expect(createLink.x).toBeGreaterThan(rolesHeading.x);
    expect(createLink.y + createLink.height / 2).toBeCloseTo(rolesHeading.y + rolesHeading.height / 2, 0);
    const mobileTab = await page.getByRole('button', { name: 'Team roles', exact: true }).boundingBox();
    const mobilePicker = await roles.getByRole('button', { name: 'Choose a team' }).boundingBox();
    expect(mobilePicker!.y).toBeGreaterThanOrEqual(createLink.y + createLink.height);
    expect(mobilePicker!.y + mobilePicker!.height).toBeLessThan(mobileTab!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width === 390) {
      await page.screenshot({ path: info.outputPath('team-role-index-mobile.png'), animations: 'disabled' });
      await roles.getByRole('button', { name: 'Team Admin', exact: true }).click();
      await expect(roles.getByRole('region', { name: 'Team Admin', exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath('team-role-detail-mobile.png'), animations: 'disabled' });
    }
  }
  expect(workspaceWrites).toBe(0);
});
