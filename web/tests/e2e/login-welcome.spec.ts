import { expect, test } from '../cross-app-test';

test('welcomes an interactive sign-in once, without greeting a failed attempt or reload', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');

  await page.goto('/login?lang=id');
  const identifier = page.locator('[name="identifier"]');
  const passwordInput = page.locator('[name="password"]');
  const submit = page.getByRole('button', { name: 'Masuk', exact: true });
  const welcome = page.locator('[data-sonner-toast]').filter({
    has: page.getByText('Selamat datang, Browser.', { exact: true }),
  });

  await page.route('**/api/v1/auth/login', (route) => route.fulfill({ status: 422, json: {} }), { times: 1 });
  await identifier.fill('browser-fixture@example.test');
  await passwordInput.fill('invalid-test-password');
  await submit.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(welcome).toHaveCount(0);

  await passwordInput.fill(password);
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Dasbor', level: 1 })).toBeVisible();
  await expect(welcome).toHaveCount(1);
  await expect(welcome.getByText('Semoga harimu lancar.', { exact: true })).toBeVisible();
  await expect(welcome.locator('[data-icon] .lucide-sparkles')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dasbor', level: 1 })).toBeVisible();
  await expect(welcome).toHaveCount(0);
});
