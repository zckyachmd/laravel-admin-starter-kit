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
  await expect(roles.getByRole('button', { name: 'Edit permissions: admin', exact: true })).toHaveCount(0);
  await expect(roles.getByText('member', { exact: true })).toHaveCount(0);

  await roles.getByRole('button', { name: 'Add custom role' }).click();
  const modal = page.getByRole('dialog');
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
  await expect(roles.getByRole('status')).toHaveText('Role saved.');
  await expect(roles.getByRole('button', { name: 'Add custom role' })).toBeFocused();

  await roles.getByRole('button', { name: 'Edit permissions: reviewer', exact: true }).click();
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
  await expect(customRole.getByText('access.read', { exact: true })).toBeHidden();
  await customRole.locator('summary').click();
  await expect(customRole.getByText('View access catalog', { exact: true })).toBeVisible();
  await expect(customRole.getByText('access.read', { exact: true })).toBeVisible();
  await expect(customRole.getByText('users.read', { exact: true })).toBeVisible();
  await expect(roles.getByRole('button', { name: 'Edit permissions: reviewer', exact: true })).toHaveCount(0);
});

for (const wording of [
  { lang: 'en', identifier: 'Email address or username', password: 'Password', signIn: 'Sign in', roleAccess: 'Role access', details: 'Check whether the baseline Admin role can sign in and open the workspace.' },
  { lang: 'id', identifier: 'Alamat email atau nama pengguna', password: 'Kata sandi', signIn: 'Masuk', roleAccess: 'Akses peran', details: 'Lihat apakah peran dasar Admin dapat masuk dan membuka ruang kerja.' },
]) {
  test(`role access describes the baseline rather than all roles (${wording.lang})`, async ({ page }) => {
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Start with npm run test:e2e.');

    await page.goto(`/login?lang=${wording.lang}`);
    await page.getByLabel(wording.identifier).fill('browser-fixture@example.test');
    await page.getByLabel(wording.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: wording.signIn, exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto(`/roles?lang=${wording.lang}`);
    await page.getByText(wording.lang === 'id' ? 'Penugasan dan akses dasar' : 'Assignments and baseline access', { exact: true }).click();
    const overview = page.getByRole('region', { name: wording.roleAccess, exact: true });
    await expect(overview).toContainText(wording.details);
    await expect(overview.getByRole('rowheader', { name: 'Admin', exact: true })).toBeVisible();
  });
}

test('an older role dialog cannot overwrite a role saved from a second tab', async ({ context, page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/roles');
  const roles = page.getByRole('region', { name: 'Role definitions' });
  const dialog = page.getByRole('dialog');
  await roles.getByRole('button', { name: 'Add custom role' }).click();
  await dialog.getByLabel('Role name').fill('two-tab-editor');
  await dialog.getByLabel('Confirm your current password').fill(password);
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toHaveCount(0);

  await roles.getByRole('button', { name: 'Edit permissions: two-tab-editor' }).click();
  await dialog.getByLabel('Role name').fill('old-tab-draft');
  const second = await context.newPage();
  await second.goto('/roles');
  await second.getByRole('button', { name: 'two-tab-editor', exact: true }).click();
  await second.getByRole('button', { name: 'Edit permissions: two-tab-editor' }).click();
  const fresh = second.getByRole('dialog');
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
  await expect(roles.getByRole('button', { name: 'Edit permissions: old-tab-draft' })).toHaveCount(0);
});

for (const width of [320, 390, 768, 1440]) {
  const touch = width < 1440;
  test.describe(`role editor dismissal on a ${width}px viewport`, () => {
    test.use({ viewport: { width, height: 844 }, isMobile: touch, hasTouch: touch });

    test('permission summary, visible editor and restored focus', async ({ page }, info) => {
      const activate = (target: Locator) => touch ? target.tap() : target.click();
      const password = process.env.CROSS_APP_FIXTURE_PASSWORD!;
      await page.goto('/login');
      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await activate(page.getByRole('button', { name: 'Sign in', exact: true }));
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto('/roles');

      const opener = page.getByRole('button', { name: 'Add custom role', exact: true });
      const dialog = page.getByRole('dialog');
      const tools = page.getByText('Assignments and baseline access', { exact: true });
      await activate(tools);
      const baseline = page.getByRole('region', { name: 'Role access', exact: true });
      const assignments = page.getByRole('region', { name: 'Application role assignments', exact: true });
      const search = assignments.getByRole('searchbox');
      const apply = assignments.getByRole('button', { name: 'Apply filters' });
      for (const control of [opener, search, apply]) {
        await expect(control).toBeVisible();
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await activate(baseline.getByRole('button', { name: 'Role access', exact: true }));
      await expect(baseline.getByRole('table')).toHaveCount(0);
      await expect(opener).toBeVisible();
      await expect(search).toBeVisible();

      const definitions = page.getByRole('region', { name: 'Role definitions' });
      const roleChoice = definitions.getByRole('button', { name: 'Admin', exact: true });
      const detail = definitions.getByRole('region', { name: 'Admin', exact: true });
      const singlePanel = !await detail.isVisible();
      await expect(roleChoice).toBeVisible();
      await activate(tools);
      await definitions.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: info.outputPath('role-catalogue.png') });
      await activate(roleChoice);
      await expect(detail.getByText('View users', { exact: true })).toBeVisible();
      await expect(detail.getByText('users.read', { exact: true })).toBeHidden();
      await expect(page.locator('main')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const permissionDetails = detail.locator('summary');
      await activate(permissionDetails);
      await expect(detail.getByText('users.read', { exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath('role-permission-details.png') });
      await activate(permissionDetails);
      await expect(detail.getByText('users.read', { exact: true })).toBeHidden();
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
      await activate(usersPermission);
      await expect(usersPermission).toBeChecked();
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
      await activate(dialog.getByRole('button', { name: 'Cancel', exact: true }));
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();

      await opener.press('Enter');
      await expect(dialog.getByLabel('Role name')).toHaveValue('');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
    });
  });
}
