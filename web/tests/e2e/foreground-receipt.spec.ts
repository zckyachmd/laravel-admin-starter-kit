import { fixtureId } from '../support/fixture-id';
import { expect, test } from '../cross-app-test';

for (const outcome of ['visible', 'blurred', 'closed'] as const) {
  test(`foreground reservation only acknowledges a displayed toast (${outcome})`, async ({ page }) => {
    let unread = false;
    let reads = 0;
    let claims = 0;
    let acknowledgments = 0;
    let releaseResponse: () => void = () => {};
    const heldResponse = new Promise<void>((resolve) => { releaseResponse = resolve; });
    const id = '018f0000-0000-7000-8000-000000000001';
    const receipt = 'a'.repeat(64);
    await page.route('**/api/v1/auth/session', (route) => route.fulfill({ json: {
      data: { id: fixtureId(9876), email: 'presentation@example.test', name: 'Nadia' },
      meta: { account_preferences: { locale: 'en', theme: 'system', timezone: 'UTC' } },
    } }));
    await page.route('**/api/v1/notifications', (route) => {
      reads++;
      return route.fulfill({ json: { data: unread ? [{
        id, type: 'portal_access_request_submitted', created_at: new Date().toISOString(), read_at: null,
      }] : [], meta: { unread_count: Number(unread) } } });
    });
    await page.route('**/api/v1/notifications/presentation', async (route) => {
      const request = route.request().postDataJSON() as { receipt?: string };
      if (request.receipt) {
        expect(request.receipt).toBe(receipt);
        acknowledgments++;
        await route.fulfill({ json: { data: [id] } });
      } else {
        claims++;
        await heldResponse;
        if (!page.isClosed()) await route.fulfill({ json: { data: [id], receipt } });
      }
    });
    await page.goto('/dashboard?lang=en');
    const bell = page.getByRole('button', { name: 'Notifications', exact: true });
    await expect(bell).toHaveAccessibleDescription('0 unread');
    await expect.poll(() => reads).toBeGreaterThan(0);
    unread = true;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => claims).toBe(1);
    if (outcome === 'blurred') await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    });
    if (outcome === 'closed') await page.close();
    releaseResponse();
    if (outcome === 'closed') {
      expect(acknowledgments).toBe(0);
      return;
    }
    if (outcome === 'blurred') {
      await expect(bell).toHaveAccessibleDescription('1 unread');
      await page.unrouteAll({ behavior: 'wait' });
      expect(acknowledgments).toBe(0);
      await expect(page.locator('[data-sonner-toast]').getByText('New Portal access request')).toHaveCount(0);
    } else {
      await expect(page.locator('[data-sonner-toast]').getByText('New Portal access request')).toBeVisible();
      await expect.poll(() => acknowledgments).toBe(1);
    }
  });
}
