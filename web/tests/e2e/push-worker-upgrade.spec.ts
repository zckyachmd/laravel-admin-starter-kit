import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { upgradeExistingPushWorker } from '../../src/features/notifications/push-worker';

const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

for (const scope of ['/', '/workspace/']) {
  test(`updates an existing worker in place at ${scope} without registering for newcomers`, async ({ page, context }) => {
    let legacyAvailable = true;
    const oldPath = scope + 'portal-push-sw.js';
    const newPath = scope + 'sw.js';
    const listener = createServer((request, response) => {
      if (request.url === scope) return response.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Worker fixture</title>');
      if (request.url === newPath) {
        return response.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-cache' }).end(source);
      }
      if (request.url === oldPath && legacyAvailable) {
        return response.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-cache' })
          .end(source.replace('/icons/icon-192.png', '/pwa/portal-icon-192.png'));
      }
      response.writeHead(404).end();
    });

    try {
      await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
      const address = listener.address();
      if (!address || typeof address === 'string') throw new Error('Missing worker fixture origin');
      const origin = `http://127.0.0.1:${address.port}`;
      const scopeUrl = origin + scope;

      await page.goto(scopeUrl);
      await page.evaluate(upgradeExistingPushWorker, scope);
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
      await page.evaluate(async (path) => {
        await navigator.serviceWorker.register(path);
        await navigator.serviceWorker.ready;
      }, oldPath);
      const initial = await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.scriptURL);
      expect(initial).toBe(origin + oldPath);

      // Like a rollout: the former script URL is no longer served. Existing
      // worker remains usable while the new script installs at the same scope.
      legacyAvailable = false;
      await page.evaluate(upgradeExistingPushWorker, scope);
      await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(
        (registration) => [registration.scope, (registration.waiting ?? registration.active)?.scriptURL],
      ))).toEqual([[scopeUrl, origin + newPath]]);
      await page.close();

      const updated = await context.newPage();
      await updated.goto(scopeUrl);
      await expect.poll(() => updated.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(
        (registration) => [registration.scope, registration.active?.scriptURL],
      ))).toEqual([[scopeUrl, origin + newPath]]);
      await updated.close();
    } finally {
      await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    }
  });
}
