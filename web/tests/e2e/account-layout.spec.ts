import { expect, test } from '@playwright/test';

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGOQdEsDIgYIBQAUZgMV6AzKPAAAAABJRU5ErkJggg==', 'base64');

test('Account tabs, private avatar and timezone work on desktop and mobile', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw Error('Run with the disposable cross-app fixture');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
  await page.goto('/account?lang=en#account-profile');
  const tabs = page.getByRole('navigation', { name: 'Account settings' });

  const add = page.getByRole('button', { name: 'Add photo' });
  await add.click();
  const addPhoto = page.getByRole('dialog', { name: 'Add photo' });
  await expect(addPhoto.getByRole('button', { name: 'Save photo' })).toBeDisabled();
  await addPhoto.getByLabel('Choose a photo').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: pixel });
  await expect(addPhoto.locator('img')).toBeVisible();
  await addPhoto.getByRole('button', { name: 'Save photo' }).click();
  const manage = page.getByRole('button', { name: 'Manage photo' });
  await expect(manage).toBeVisible();
  const topbarAvatar = page.getByRole('button', { name: 'Account menu' }).locator('img');
  await expect(topbarAvatar).toBeVisible();
  await page.reload();
  await expect(topbarAvatar).toBeVisible();
  await manage.click();
  await page.getByRole('dialog', { name: 'Manage photo' }).getByRole('button', { name: 'Remove photo' }).click();
  const remove = page.getByRole('alertdialog', { name: 'Remove photo' });
  await expect(remove.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await remove.getByRole('button', { name: 'Remove photo' }).click();
  await expect(add).toBeVisible();
  await expect(topbarAvatar).toHaveCount(0);

  await tabs.getByRole('link', { name: 'Preferences' }).click();
  const zone = page.getByRole('textbox', { name: /Time zone/ });
  const save = page.getByRole('button', { name: 'Save preferences' });
  await zone.fill('Not/AZone');
  await save.click();
  await expect(zone).toHaveAttribute('aria-invalid', 'true');
  await zone.fill('Asia/Jakarta');
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Preference saved.' })).toBeVisible();
  await page.reload();
  await expect(zone).toHaveValue('Asia/Jakarta');

  await page.setViewportSize({ width: 320, height: 780 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await zone.clear();
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Preference saved.' })).toBeVisible();
  await tabs.getByRole('link', { name: 'Security' }).click();
  const passwordTrigger = page.getByRole('button', { name: 'Change password' });
  await passwordTrigger.click();
  await expect(page.getByRole('dialog', { name: 'Change password' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(passwordTrigger).toBeFocused();
  await tabs.getByRole('link', { name: 'Sessions' }).click();
  await expect(page.getByText('Current session', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.goBack();
  await expect(tabs.getByRole('link', { name: 'Security' })).toHaveAttribute('aria-current', 'page');
});
