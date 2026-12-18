import { expect, test } from '../cross-app-test';

test('admin reviews settings, respects the deployment ceiling, and verifies saved state after reload', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Instance Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Instance Settings', exact: true })).toBeVisible();

  const roles = page.getByRole('switch', { name: 'Custom role definitions', exact: true });
  const assignments = page.getByRole('switch', { name: 'Custom role assignments', exact: true });
  await expect(roles).toBeChecked();
  await expect(assignments).toBeChecked();
  // This Teams fixture does not enable team invitations at deployment.
  await expect(page.getByRole('switch', { name: 'Team invitations', exact: true })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Member invitations', exact: true })).toHaveCount(0);

  async function save() {
    await page.getByRole('button', { name: 'Review changes' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm settings changes' });
    const passwordInput = dialog.getByLabel('Confirm your current password');
    await expect(passwordInput).toBeEmpty();
    await passwordInput.fill(password!);
    await dialog.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Settings saved.')).toBeVisible();
  }

  await assignments.uncheck();
  await save();
  await page.reload();
  await expect(assignments).not.toBeChecked();
  await expect(roles).toBeChecked();
  await assignments.check();
  await save();
  await page.reload();
  await expect(assignments).toBeChecked();
});

test('one global admission selector reviews and saves the effective mode at 320px', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Start with npm run test:e2e.');

  let direct = false;
  let invite = false;
  const writes: Record<string, boolean>[] = [];
  const item = (name: string, enabled: boolean) => ({
    available: true, enabled, labels: { en: { name, description: '' }, id: { name, description: '' } },
  });
  await page.route('**/api/v1/settings', async (route) => {
    if (route.request().method() === 'PATCH') {
      const { settings } = route.request().postDataJSON() as { settings: Record<string, boolean> };
      writes.push(settings);
      direct = settings.team_direct_add ?? direct;
      invite = settings.team_invitations ?? invite;
    }
    await route.fulfill({ json: { data: { requires_totp: false, settings: {
      role_definitions: item('Custom role definitions', true), role_assignments: item('Custom role assignments', true),
      team_direct_add: item('Direct team member addition', direct), team_invitations: item('Team invitations', invite),
    } } } });
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/login');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/settings?lang=en');

  const mode = page.getByRole('combobox', { name: 'Membership admission', exact: true });
  await expect(mode).toHaveValue('');
  await expect(page.getByRole('switch')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Review changes' })).toBeDisabled();
  const assertNoOverflow = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  };
  await assertNoOverflow();

  const save = async (summary: string) => {
    await page.getByRole('button', { name: 'Review changes' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm settings changes' });
    await expect(dialog).toContainText('Membership admission: '+summary);
    await expect(dialog).not.toContainText('Direct team member addition:');
    await expect(dialog).not.toContainText('Team invitations:');
    await assertNoOverflow();
    await dialog.getByLabel('Confirm your current password').fill(password);
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toHaveCount(0);
  };

  await mode.selectOption('invite');
  await save('Invite member');
  expect(writes[0]).toEqual({ team_invitations: true, team_direct_add: false });
  await expect(mode).toHaveValue('invite');
  await mode.selectOption('direct');
  await save('Add directly');
  expect(writes[1]).toEqual({ team_direct_add: true });
  expect(invite).toBe(true);
  await mode.selectOption('invite');
  await save('Invite member');
  expect(writes[2]).toEqual({ team_invitations: true, team_direct_add: false });
  await expect(mode).toHaveValue('invite');
});
