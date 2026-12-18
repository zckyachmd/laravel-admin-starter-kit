import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const width of [1440, 390, 320]) {
  test('command launcher and search field share rounded controls at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(200), name: 'Reviewer', email: 'reviewer@example.test', navigation: { users: true, roles: true } },
      meta: { account_preferences: { locale: 'en', theme: 'light' } },
    } }));
    await page.goto('/dashboard?lang=en');
    const header = page.locator('.portal-topbar');
    const sibling = header.getByRole('button', { name: 'Notifications', exact: true });
    const radius = await sibling.evaluate((element) => getComputedStyle(element).borderRadius);
    expect(radius).toBe('9px');
    const menu = header.getByRole('button', { name: 'Menu', exact: true });
    let trigger = header.getByRole('button', { name: 'Search commands', exact: true });
    if (width < 768) {
      await expect(trigger).toBeHidden();
      await menu.click();
      trigger = page.getByRole('dialog', { name: 'Menu', exact: true }).getByRole('button', { name: 'Search commands', exact: true });
      expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(trigger.locator('kbd')).toHaveCount(1);
      await expect(trigger.locator('kbd')).toHaveCSS('border-radius', '4px');
    }
    await expect(trigger).toHaveCSS('border-radius', radius);
    await page.screenshot({ path: info.outputPath('command-launcher.png'), animations: 'disabled' });
    if (width < 768) await trigger.click();
    else await trigger.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Search commands' });
    const input = dialog.getByRole('combobox');
    await expect(input).toBeFocused();
    await expect(dialog.locator('.portal-command-query')).toHaveCSS('border-radius', radius);
    await input.fill('Users');
    await expect(dialog.getByRole('option', { name: /Users/ })).toBeVisible();
    await page.screenshot({ path: info.outputPath('command-field.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(width < 768 ? menu : trigger).toBeFocused();
  });
}
