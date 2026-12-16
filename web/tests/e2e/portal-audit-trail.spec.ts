import { expect, test } from '@playwright/test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

test('opens the independently authorized audit trail by sidebar, command and deep link', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(prefix + '/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  const auditLink = nav.getByRole('link', { name: 'Audit trail', exact: true });
  await expect(auditLink).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Activity', exact: true })).toBeVisible();
  const listing = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/audit-trail');
  await auditLink.click();
  expect((await listing).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Audit trail', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'All events' })).toBeVisible();

  const response = await page.goto(prefix + '/audit-trail?lang=id');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Jejak audit', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Cari perintah', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Cari perintah' });
  await dialog.getByRole('combobox').fill('Jejak audit');
  await expect(dialog.getByRole('option', { name: /Jejak audit/ })).toHaveCount(1);
});
