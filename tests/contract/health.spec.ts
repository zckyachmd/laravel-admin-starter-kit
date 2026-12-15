import { expect, test } from '@playwright/test';
import type { operations } from '../../web/src/lib/api/generated/v1';

type Health = operations['readHealth']['responses'][200]['content']['application/json'];
const expected = { data: { status: 'ok' } } satisfies Health;

test('health serves the public OpenAPI response without opening a session', async ({ request }) => {
  const response = await request.get('/api/v1/health', { headers: { Accept: 'application/json' } });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/json');
  expect(response.headers()['set-cookie']).toBeUndefined();
  expect(await response.json()).toEqual(expected);
});

test('guest session status is unauthorized and not cacheable', async ({ request }) => {
  const response = await request.get('/api/v1/auth/session', { headers: { Accept: 'application/json' } });
  expect(response.status()).toBe(401);
  expect(response.headers()['cache-control']?.split(',').map((directive) => directive.trim()).sort())
    .toEqual(['no-store', 'private']);
  expect(await response.json()).toEqual({ message: expect.any(String) });
});
