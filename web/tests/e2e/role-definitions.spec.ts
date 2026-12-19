import { expect, test, type Locator } from '../cross-app-test';

test('admin creates and edits a custom role, but system roles are read only', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/roles');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto('/roles');

  const roles = page.getByRole('region', { name: 'Role definitions' });
  await expect(roles.getByText('System role · read only', { exact: true })).toHaveCount(1);
  await expect(roles.getByRole('link', { name: 'Edit role: admin', exact: true })).toHaveCount(0);
  await expect(roles.getByText('member', { exact: true })).toHaveCount(0);

  await roles.getByRole('link', { name: 'Create role' }).click();
  await expect(page).toHaveURL(/\/roles\/create$/);
  expect((await page.reload())?.status()).toBe(200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const modal = page.getByRole('region', { name: 'Create role', exact: true }).or(page.getByRole('region', { name: 'Edit role', exact: true }));
  await expect(modal).toBeVisible();
  const name = modal.getByLabel('Role name');
  await name.fill('Not a slug');
  await modal.getByRole('checkbox', { name: 'View users', exact: true }).check();
  await modal.getByLabel('Confirm your current password').fill(password);
  await modal.getByRole('button', { name: 'Save role' }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveJSProperty('validationMessage', 'Use lowercase letters, digits, hyphens or periods, e.g. content-reviewer.');
  await name.fill('reviewer');
  await modal.getByRole('button', { name: 'Save role' }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText('Role saved.', { exact: true })).toBeVisible();

  await roles.getByRole('link', { name: 'Edit role: reviewer', exact: true }).click();
  await expect(page).toHaveURL(/\/roles\/\d+\/edit$/);
  expect((await page.reload())?.status()).toBe(200);
  await expect(modal.getByLabel('Role name')).toHaveValue('reviewer');
  await expect(modal.getByRole('checkbox', { name: 'View users', exact: true })).toBeChecked();
  await expect(modal.getByLabel('Confirm your current password')).toBeEmpty();
  await modal.getByLabel('Role name').fill('review-team');
  await modal.getByRole('checkbox', { name: 'View access catalog', exact: true }).check();
  await modal.getByLabel('Confirm your current password').fill(password);
  await modal.getByRole('button', { name: 'Save role' }).click();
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
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);

  await roles.getByRole('link', { name: 'Edit role: two-tab-editor' }).click();
  await dialog.getByLabel('Role name').fill('old-tab-draft');
  const second = await context.newPage();
  await second.goto('/roles');
  await second.getByRole('button', { name: 'two-tab-editor', exact: true }).click();
  await second.getByRole('link', { name: 'Edit role: two-tab-editor' }).click();
  const fresh = second.getByRole('region', { name: 'Edit role', exact: true });
  await fresh.getByLabel('Role name').fill('new-tab-save');
  await fresh.getByLabel('Confirm your current password').fill(password);
  await fresh.getByRole('button', { name: 'Save role' }).click();
  await expect(fresh).toHaveCount(0);
  await second.close();

  await dialog.getByLabel('Confirm your current password').fill(password);
  const conflict = page.waitForResponse((entry) => entry.request().method() === 'PATCH' && entry.url().includes('/api/v1/access/roles/'));
  await dialog.getByRole('button', { name: 'Save role' }).click();
  expect((await conflict).status()).toBe(412);
  await expect(dialog.getByRole('alert')).toContainText('This role changed after you opened it.');
  await expect(dialog.getByLabel('Role name')).toHaveValue('old-tab-draft');
  await expect(dialog.getByLabel('Confirm your current password')).toBeEmpty();
  await expect(dialog.getByRole('button', { name: 'Save role' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Reload role list' }).click();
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
      const save = dialog.getByRole('button', { name: 'Save role', exact: true });
      await expect(total).toHaveText('0 permissions selected');
      if (width < 600) await expect(save).toBeInViewport({ ratio: 1 });
      const usersPermission = dialog.getByRole('checkbox', { name: 'View users', exact: true });
      const usersGroup = dialog.getByRole('button', { name: /^User management/ });
      const compact = width < 600;
      if (compact) {
        await expect(usersGroup).toHaveAttribute('aria-expanded', 'false');
        await expect(usersPermission).toBeHidden();
        expect((await usersGroup.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await activate(usersGroup);
        await expect(usersGroup).toHaveAttribute('aria-expanded', 'true');
      } else {
        await expect(usersGroup).toBeHidden();
      }
      await expect(usersPermission).toBeVisible();
      await expect(usersPermission).toHaveAttribute('value', 'users.read');
      await expect(usersPermission).toHaveAttribute('data-slot', 'checkbox');
      if (!compact) {
        const exportPermission = dialog.getByRole('checkbox', { name: 'Export users', exact: true });
        const workspacePermission = dialog.getByRole('checkbox', { name: 'Manage own account', exact: true });
        await activate(workspacePermission);
        await activate(dialog.getByRole('button', { name: 'Select all: User management', exact: true }));
        await expect(usersPermission).toBeChecked();
        await expect(exportPermission).toBeChecked();
        expect((await usersPermission.boundingBox())!.x).toBeCloseTo((await exportPermission.boundingBox())!.x, 0);
        await activate(dialog.getByRole('button', { name: 'Clear all: User management', exact: true }));
        await expect(usersPermission).not.toBeChecked();
        await expect(exportPermission).not.toBeChecked();
        await expect(workspacePermission).toBeChecked();
        await activate(workspacePermission);
      }
      await activate(usersPermission);
      await expect(usersPermission).toBeChecked();
      await expect(total).toHaveText('1 permission selected');
      if (compact) {
        await activate(usersGroup);
        await expect(usersPermission).toBeHidden();
        await activate(usersGroup);
        await expect(usersPermission).toBeChecked();
      }
      const name = dialog.getByLabel('Role name');
      const shortHeight = (await name.boundingBox())!.height;
      const long = 'w'.repeat(64);
      await name.fill(long);
      await expect(name).toHaveValue(long);
      expect(await name.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(await name.evaluate((el) => el.clientWidth));
      if (compact && await page.evaluate(() => CSS.supports('field-sizing: content'))) {
        expect((await name.boundingBox())!.height).toBeGreaterThan(shortHeight);
      }
      await page.screenshot({ path: info.outputPath('role-permission-editor.png') });
      await dialog.getByLabel('Role name').fill('unsaved-draft');
      if (compact) {
        await activate(save);
        const proof = dialog.getByLabel('Confirm your current password');
        await expect(proof).toBeFocused();
        await expect(proof).toBeInViewport({ ratio: 1 });
        const proofBox = (await proof.boundingBox())!;
        const actionBox = (await dialog.locator('.roles-editor-actions').boundingBox())!;
        expect(proofBox.y + proofBox.height).toBeLessThanOrEqual(actionBox.y);
        const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
        await page.keyboard.press('Tab');
        await expect(cancel).toBeFocused();
        await expect(cancel).toBeInViewport({ ratio: 1 });
        await page.keyboard.press('Tab');
        await expect(save).toBeFocused();
        await expect(save).toBeInViewport({ ratio: 1 });
      }
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }));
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
