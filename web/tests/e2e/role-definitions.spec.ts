import { expect, test, type Locator } from '../cross-app-test';
import { approveRoleReview, reviewRole } from '../support/role-review';

async function expectEditorFullWidth(section: Locator) {
  const area = (await section.boundingBox())!;
  const editor = (await section.locator('.roles-editor').boundingBox())!;
  const footer = (await section.locator('.roles-editor-actions').boundingBox())!;
  expect(editor.x).toBeCloseTo(area.x, 0);
  expect(editor.width).toBeCloseTo(area.width, 0);
  expect(footer.width).toBeCloseTo(area.width, 0);
}

test('admin creates and edits a custom role, but system roles are read only', async ({ page }, info) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/roles');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  let releaseCatalog!: () => void;
  const holdCatalog = () => new Promise<void>((resolve) => { releaseCatalog = resolve; });
  let pendingCatalog = holdCatalog();
  await page.route('**/api/v1/access/roles', async (route) => {
    if (route.request().method() === 'GET') await pendingCatalog;
    await route.continue();
  });
  await page.goto('/roles');

  const roles = page.getByRole('region', { name: 'Role definitions' });
  await expect(roles.getByRole('status').locator('.roles-catalogue-list [data-slot=skeleton]')).toHaveCount(8);
  releaseCatalog();
  const systemFlag = roles.getByText('System role · read only', { exact: true });
  await expect(systemFlag).toHaveCount(1);
  await expect(roles.locator('header.roles-detail-header').getByText('System role · read only', { exact: true })).toBeVisible();
  await expect(roles.locator('header.roles-detail-header').getByText('3 assigned users', { exact: true })).toBeVisible();
  await expect(roles.locator('.roles-catalogue-list').getByText('Protected', { exact: true })).toHaveCount(0);
  await expect(roles.getByRole('link', { name: 'Edit role: admin', exact: true })).toHaveCount(0);
  await expect(roles.getByText('member', { exact: true })).toHaveCount(0);

  pendingCatalog = holdCatalog();
  await roles.getByRole('link', { name: 'Create role' }).click();
  await expect(page).toHaveURL(/\/roles\/create$/);
  const create = page.getByRole('region', { name: 'Create role', exact: true });
  await expect(create.getByRole('status').locator('.roles-permission-toolbar [data-slot=skeleton]')).toHaveCount(2);
  await expect(create.getByRole('checkbox')).toHaveCount(0);
  releaseCatalog();
  expect((await page.reload())?.status()).toBe(200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const modal = page.getByRole('region', { name: 'Create role', exact: true }).or(page.getByRole('region', { name: 'Edit role', exact: true }));
  await expect(modal).toBeVisible();
  const name = modal.getByLabel('Role name');
  await name.fill('Not a slug');
  await modal.getByRole('checkbox', { name: 'View users', exact: true }).check();
  await expect(modal.getByRole('button', { name: 'Review role' })).toBeDisabled();
  await expect(name).toHaveJSProperty('validationMessage', 'Use lowercase letters, digits, hyphens or periods, e.g. content-reviewer.');
  await name.fill('reviewer');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expectEditorFullWidth(modal);
  await page.screenshot({ path: info.outputPath('create-matrix.png'), animations: 'disabled' });
  let writes = 0;
  page.on('request', (request) => {
    if (['POST', 'PATCH'].includes(request.method()) && request.url().includes('/api/v1/access/roles')) writes++;
  });
  const firstReview = await reviewRole(page, 'create');
  await expect(firstReview.getByText('View users', { exact: true })).toBeVisible();
  await expect(firstReview.getByLabel('Confirm your current password')).toHaveCount(0);
  expect(writes).toBe(0);
  await firstReview.getByRole('button', { name: 'Back to editing' }).click();
  await expect(modal.getByRole('button', { name: 'Review role' })).toBeFocused();
  await expect(modal.getByRole('checkbox', { name: 'View users', exact: true })).toBeChecked();
  await (await approveRoleReview(page, 'create', password)).getByRole('button', { name: 'Save role' }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText('Role saved.', { exact: true })).toBeVisible();

  await roles.getByRole('link', { name: 'Edit role: reviewer', exact: true }).click();
  await expect(page).toHaveURL(/\/roles\/\d+\/edit$/);
  expect((await page.reload())?.status()).toBe(200);
  await expect(modal.getByLabel('Role name')).toHaveValue('reviewer');
  await expect(modal.locator('[data-slot=page-heading]')).toContainText('0 assigned users');
  await expect(modal.getByRole('checkbox', { name: 'View users', exact: true })).toBeChecked();
  await expect(modal.getByLabel('Confirm your current password')).toHaveCount(0);
  await modal.getByLabel('Role name').fill('review-team');
  await modal.getByRole('checkbox', { name: 'View access catalog', exact: true }).check();
  await modal.getByRole('checkbox', { name: 'View users', exact: true }).uncheck();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expectEditorFullWidth(modal);
  await page.locator('.roles-permission-body').evaluate((element) => element.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('edit-matrix.png'), animations: 'disabled' });
  const changed = await reviewRole(page, 'edit');
  await expect(changed.getByText('Added', { exact: true })).toBeVisible();
  await expect(changed.getByText('View access catalog', { exact: true })).toBeVisible();
  await expect(changed.getByText('Removed', { exact: true })).toBeVisible();
  await expect(changed.getByText('View users', { exact: true })).toBeVisible();
  expect(writes).toBe(1);
  expect((await changed.boundingBox())!.width).toBeLessThanOrEqual(512);
  await page.screenshot({ path: info.outputPath('edit-review.png'), animations: 'disabled' });
  await changed.getByRole('button', { name: 'Continue to verify' }).click();
  const verify = page.getByRole('dialog', { name: 'Verify your identity' });
  await verify.getByLabel('Confirm your current password').fill(password);
  await verify.getByRole('button', { name: 'Save role' }).click();
  await expect(modal).toHaveCount(0);

  await page.reload();
  await roles.getByRole('button', { name: 'review-team', exact: true }).click();
  const customRole = roles.getByRole('region', { name: 'review-team', exact: true });
  await expect(customRole.getByText('View access catalog', { exact: true })).toBeVisible();
  await expect(customRole.getByText('Permission details', { exact: true })).toHaveCount(0);
  await expect(customRole.getByText('access.read', { exact: true })).toHaveCount(0);
  await expect(roles.getByRole('link', { name: 'Edit role: reviewer', exact: true })).toHaveCount(0);
});

test('an older role page cannot overwrite a role saved from a second tab', async ({ context, page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/roles');
  const roles = page.getByRole('region', { name: 'Role definitions' });
  const dialog = page.getByRole('region', { name: /^(Create|Edit) role$/ });
  await roles.getByRole('link', { name: 'Create role' }).click();
  await dialog.getByLabel('Role name').fill('two-tab-editor');
  await (await approveRoleReview(page, 'create', password)).getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);

  await roles.getByRole('link', { name: 'Edit role: two-tab-editor' }).click();
  await dialog.getByLabel('Role name').fill('old-tab-draft');
  const second = await context.newPage();
  await second.goto('/roles');
  await second.getByRole('button', { name: 'two-tab-editor', exact: true }).click();
  await second.getByRole('link', { name: 'Edit role: two-tab-editor' }).click();
  const fresh = second.getByRole('region', { name: 'Edit role', exact: true });
  await fresh.getByLabel('Role name').fill('new-tab-save');
  await (await approveRoleReview(second, 'edit', password)).getByRole('button', { name: 'Save role' }).click();
  await expect(fresh).toHaveCount(0);
  await second.close();

  const verification = await approveRoleReview(page, 'edit', password);
  const conflict = page.waitForResponse((entry) => entry.request().method() === 'PATCH' && entry.url().includes('/api/v1/access/roles/'));
  await verification.getByRole('button', { name: 'Save role' }).click();
  expect((await conflict).status()).toBe(412);
  await expect(verification.getByRole('alert')).toContainText('This role changed after you opened it.');
  await expect(verification.getByText('old-tab-draft', { exact: true })).toBeVisible();
  await expect(verification.getByLabel('Confirm your current password')).toHaveCount(0);
  await expect(verification.getByRole('button', { name: 'Save role' })).toHaveCount(0);
  await verification.getByRole('button', { name: 'Reload role list' }).click();
  await expect(roles.getByRole('button', { name: 'new-tab-save', exact: true })).toBeVisible();
  await expect(roles.getByRole('link', { name: 'Edit role: old-tab-draft' })).toHaveCount(0);
});

for (const width of [320, 390, 768, 1440]) {
  const touch = width < 1440;
  test.describe(`dedicated role editor on a ${width}px viewport`, () => {
    test.use({ viewport: { width, height: width === 320 ? 696 : 844 }, isMobile: touch, hasTouch: touch });

    test('permission summary, collapsible groups and cancel navigation', async ({ page }, info) => {
      const activate = (target: Locator) => touch ? target.tap() : target.click();
      const password = process.env.CROSS_APP_FIXTURE_PASSWORD!;
      await page.goto('/login');
      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await activate(page.getByRole('button', { name: 'Sign in', exact: true }));
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto('/roles');

      const opener = page.getByRole('link', { name: 'Create role', exact: true });
      const dialog = page.getByRole('region', { name: /^(Create|Edit) role$/ });
      await expect(page.getByText('Assignments and baseline access', { exact: true })).toHaveCount(0);
      await expect(opener).toBeVisible();
      expect((await opener.boundingBox())?.height).toBeGreaterThanOrEqual(44);

      const definitions = page.getByRole('region', { name: 'Role definitions' });
      const roleChoice = definitions.getByRole('button', { name: 'Admin', exact: true });
      const detail = definitions.getByRole('region', { name: 'Admin', exact: true });
      const singlePanel = !await detail.isVisible();
      await expect(roleChoice).toBeVisible();
      await definitions.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: info.outputPath('role-catalogue.png') });
      await activate(roleChoice);
      await expect(detail.getByText('View users', { exact: true })).toBeVisible();
      const scroll = detail.getByRole('region', { name: 'Permissions', exact: true });
      await expect.poll(() => scroll.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
      await scroll.focus();
      const headY = (await detail.locator('header').boundingBox())!.y;
      await page.keyboard.press('PageDown');
      await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect((await detail.locator('header').boundingBox())!.y).toBe(headY);
      await expect(detail.getByText('users.read', { exact: true })).toBeHidden();
      await expect(page.locator('main')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect(detail.getByText('Permission details', { exact: true })).toHaveCount(0);
      if (singlePanel) {
        await expect(roleChoice).toBeHidden();
        await activate(detail.getByRole('button', { name: 'All roles' }));
        await expect(roleChoice).toBeFocused();
      }
      const find = definitions.getByRole('searchbox', { name: 'Search roles' });
      await find.fill('No role');
      await expect(definitions.getByText('No roles match your search.')).toBeVisible();
      await expect(detail).toHaveCount(0);
      await activate(definitions.getByRole('button', { name: 'Clear role search' }));
      await expect(roleChoice).toBeVisible();

      await activate(opener);
      await expect(dialog).toBeVisible();
      const total = dialog.getByRole('status');
      const reviewButton = dialog.getByRole('button', { name: 'Review role', exact: true });
      await expect(reviewButton).toBeDisabled();
      await expect(total).toHaveText('0 permissions selected');
      const matrix = dialog.getByRole('table', { name: 'Permissions' });
      const permissionBody = dialog.locator('.roles-permission-body');
      if (width < 600) expect((await permissionBody.boundingBox())!.height).toBeGreaterThanOrEqual(200);
      const compact = !await matrix.isVisible();
      if (width < 600) {
        expect(compact).toBe(true);
        await expect(reviewButton).toBeInViewport({ ratio: 1 });
      }
      if (width === 1440) {
        await expectEditorFullWidth(dialog);
        await page.setViewportSize({ width: 1920, height: 900 });
        await expectEditorFullWidth(dialog);
        await page.setViewportSize({ width, height: 844 });
        await expect(reviewButton).toBeInViewport({ ratio: 1 });
        expect(compact).toBe(false);
        await page.setViewportSize({ width, height: 768 });
        const body = dialog.locator('.roles-permission-body');
        const fixedControls = [dialog.getByLabel('Role name'), dialog.getByRole('searchbox', { name: 'Find permission' }), reviewButton];
        const before = await Promise.all(fixedControls.map(async (item) => (await item.boundingBox())!.y));
        await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
        await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
        expect(await Promise.all(fixedControls.map(async (item) => (await item.boundingBox())!.y))).toEqual(before);
        await page.setViewportSize({ width, height: 844 });
        await expect(matrix.getByRole('columnheader')).toHaveText(['Module', 'Read', 'Write', 'Other']);
        const cells = matrix.getByRole('row', { name: /^User management/ }).getByRole('cell');
        await expect(cells.nth(0).getByRole('checkbox', { name: 'Export users', exact: true })).toBeVisible();
        await expect(cells.nth(1).getByRole('checkbox', { name: 'Invite members', exact: true })).toBeVisible();
      }
      const usersPermission = dialog.getByRole('checkbox', { name: 'View users', exact: true });
      const usersGroup = dialog.getByRole('button', { name: /^User management/ });
      if (compact) {
        await expect(usersGroup).toHaveAttribute('aria-expanded', 'false');
        await expect(usersPermission).toBeHidden();
      }
      const presets = dialog.getByRole('button', { name: 'Presets', exact: true });
      await activate(presets);
      const userPreset = page.getByRole('menuitemcheckbox', { name: 'User management', exact: true });
      await expect(userPreset).toHaveAttribute('aria-checked', 'false');
      await activate(userPreset);
      await expect(userPreset).toHaveAttribute('aria-checked', 'true');
      await expect(total).toHaveText('1 permission selected');
      await expect(usersPermission).toBeChecked();
      await expect(dialog.getByRole('checkbox', { name: 'Export users', exact: true })).not.toBeChecked();
      await expect(dialog.getByRole('checkbox', { name: 'Invite members', exact: true })).not.toBeChecked();
      await activate(userPreset);
      await expect(userPreset).toHaveAttribute('aria-checked', 'false');
      await page.keyboard.press('Escape');
      await expect(presets).toBeFocused();
      if (compact) await expect(usersGroup).toHaveAttribute('aria-expanded', 'true');
      await expect(usersPermission).toBeVisible();
      await expect(usersPermission).toHaveAttribute('value', 'users.read');
      await expect(total).toHaveText('0 permissions selected');
      const permissionOption = usersPermission.locator('..');
      const check = (await usersPermission.boundingBox())!;
      const label = (await permissionOption.locator('span').boundingBox())!;
      expect(check.x + check.width).toBeLessThan(label.x);
      await expect(permissionOption).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      if (!touch) await permissionOption.hover();
      await expect(permissionOption).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await activate(usersPermission);
      await expect(usersPermission).toBeChecked();
      await expect(permissionOption).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(total).toHaveText('1 permission selected');

      const findPermission = dialog.getByRole('searchbox', { name: 'Find permission' });
      await findPermission.fill('No such permission');
      await expect(dialog.getByText('No permissions match your search.')).toBeVisible();
      await expect(total).toHaveText('1 permission selected');
      await activate(dialog.getByRole('button', { name: 'Clear permission search' }));
      await expect(usersPermission).toBeChecked();
      if (!compact) {
        await findPermission.fill('View users');
        await expect(matrix.getByRole('columnheader')).toHaveText(['Module', 'Read', 'Write', 'Other']);
        await activate(dialog.getByRole('button', { name: 'Clear permission search' }));
      }

      const name = dialog.getByLabel('Role name');
      const shortHeight = (await name.boundingBox())!.height;
      const long = 'w'.repeat(64);
      await name.fill(long);
      await expect(name).toHaveValue(long);
      expect(await name.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(await name.evaluate((el) => el.clientWidth));
      if (compact && width < 600 && await page.evaluate(() => CSS.supports('field-sizing: content'))) {
        expect((await name.boundingBox())!.height).toBeGreaterThan(shortHeight);
      }
      await name.fill('operations-reviewer');
      await name.evaluate((element) => element.blur());
      await page.screenshot({ path: info.outputPath('role-permission-editor.png'), animations: 'disabled' });
      await activate(reviewButton);
      const review = page.getByRole('dialog', { name: 'Review role' });
      await expect(review.getByText('View users', { exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath('role-permission-review.png'), animations: 'disabled' });
      await activate(review.getByRole('button', { name: 'Continue to verify' }));
      const proof = page.getByRole('dialog', { name: 'Verify your identity' });
      const proofField = proof.getByLabel('Confirm your current password');
      await expect(proofField).not.toBeFocused();
      await activate(proof.getByRole('button', { name: 'Save role' }));
      await expect(proofField).toBeFocused();
      await expect(proofField).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
      await expect(reviewButton).toBeFocused();
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }));
      const discard = page.getByRole('dialog', { name: 'Discard your changes?' });
      await activate(discard.getByRole('button', { name: 'Keep editing' }));
      await expect(name).toHaveValue('operations-reviewer');
      await page.evaluate(() => window.history.back());
      await expect(discard).toBeVisible();
      await activate(discard.getByRole('button', { name: 'Discard changes', exact: true }));
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/roles$/);
      await expect(opener).toBeVisible();

      await activate(opener);
      await expect(dialog.getByLabel('Role name')).toHaveValue('');
      await page.goBack();
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeVisible();
    });
  });
}
