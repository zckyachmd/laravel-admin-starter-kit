import { expect, test } from '../cross-app-test';

test('Portal entry documents cannot be framed or MIME-sniffed', async ({ request }) => {
  const prefix = process.env.CROSS_APP_PORTAL_PREFIX;
  const base = prefix ? '/' + prefix : '';
  for (const path of ['/login', '/dashboard']) {
    const response = await request.get(base + path);
    expect(response.ok()).toBe(true);
    const headers = response.headers();
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['cache-control']).toBe('private, no-store');
  }
});
