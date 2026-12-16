import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, password: string) {
  await page.goto('/login?lang=en');
  await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`ending another real session shows a single Sonner notice at ${viewport.width}px`, async ({ browser, page, baseURL }) => {
    const mobile = viewport.width < 500;
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: mobile ? 'dark' : 'light', reducedMotion: 'reduce' });
    const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
    if (!password) throw new Error('Run with the disposable cross-app fixture.');
    const other = await browser.newContext({ baseURL,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1',
    });
    try {
      const otherPage = await other.newPage();
      await signIn(otherPage, password);
      await signIn(page, password);
      await page.goto('/account?lang=en#account-sessions');
      const region = page.getByRole('region', { name: 'Devices and sessions' });
      const end = region.getByRole('button', { name: /End session · .*iOS/ });
      await end.click();
      const confirm = page.getByRole('alertdialog');
      await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await confirm.getByRole('button', { name: 'Confirm end session' }).click();
      await expect(confirm).toHaveCount(0);
      const toast = page.locator('[data-sonner-toast][data-type="success"]');
      await expect(toast).toContainText('Session ended.');
      await expect(toast).not.toHaveAttribute('data-rich-colors', 'true');
      expect((await toast.boundingBox())?.width).toBeLessThanOrEqual(mobile ? 330 : 320);
      const capture = process.env.ACCOUNT_TOAST_CAPTURE_DIR;
      if (capture) await page.screenshot({
        path: `${capture}/session-toast-${mobile ? 'dark-mobile' : 'light'}.png`,
        animations: 'disabled',
      });
      await expect(region.getByText('Session ended.')).toHaveCount(0);
      await expect(end).toHaveCount(0);
      await otherPage.reload();
      await expect(otherPage.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();
    } finally {
      await other.close();
    }
  });
}

test('a private revocation signal sends the ended client to login without reloading', async ({ browser, page, baseURL }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Run with the disposable cross-app fixture.');
  const target = await browser.newContext({ baseURL,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1',
  });
  const targetPage = await target.newPage();
  const channel = 'private-auth.session.' + 'a'.repeat(64);
  let revoke: (() => void) | undefined;
  try {
    await targetPage.route('**/api/v1/auth/capabilities', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, data: { ...json.data, inbox_realtime: { key: 'fixture_realtime_01', path: '/realtime' } } } });
    });
    await targetPage.route('**/api/v1/auth/session', async (route) => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, data: { ...json.data, realtime_session_channel: channel } } });
    });
    await targetPage.route(/\/broadcast-auth$/, (route) => route.fulfill({ json: { auth: 'fixture:signature' } }));
    await targetPage.routeWebSocket(/\/realtime\/app\/fixture_realtime_01\?/, (socket) => {
      socket.onMessage((message) => {
        const event = JSON.parse(String(message));
        if (event.event !== 'pusher:subscribe') return;
        const subscribed = event.data.channel;
        socket.send(JSON.stringify({ event: 'pusher_internal:subscription_succeeded', channel: subscribed, data: '{}' }));
        if (subscribed === channel) revoke = () => socket.send(JSON.stringify({ event: 'session.revoked', channel, data: '{}' }));
      });
      socket.send(JSON.stringify({ event: 'pusher:connection_established', data: JSON.stringify({ socket_id: '1.1', activity_timeout: 120 }) }));
    });
    await signIn(targetPage, password);
    await expect.poll(() => typeof revoke).toBe('function');
    await signIn(page, password);
    await page.goto('/account?lang=en#account-sessions');
    await page.getByRole('button', { name: /End session · .*iOS/ }).click();
    const ended = page.waitForResponse(r => r.url().endsWith('/account/sessions/revoke') && r.status() === 204);
    await page.getByRole('button', { name: 'Confirm end session' }).click();
    await ended;

    // The idle client receives a server event, not a navigation/focus or API poll.
    revoke?.();
    await expect(targetPage.getByRole('heading', { name: 'Sign in again' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Devices and sessions' })).toBeVisible();
  } finally {
    await target.close();
  }
});
