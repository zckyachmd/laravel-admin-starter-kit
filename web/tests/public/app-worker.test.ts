import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';

const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const offline = readFileSync(new URL('../../public/offline.html', import.meta.url), 'utf8');

function setup() {
  const scope = 'https://starter.example.test/workspace/';
  const listeners = new Map<string, (event: never) => void>();
  const addEventListener = (type: string, callback: (event: never) => void) => listeners.set(type, callback);
  const previous = new Map<string, Response>();
  const claim = vi.fn();
  const entries = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: string) => entries.get(key)?.clone()),
    put: vi.fn(async (key: string, response: Response) => entries.set(key, response)),
  };
  const remove = vi.fn(async () => true);
  const get = vi.fn<typeof fetch>();
  runInNewContext(source, {
    URL, Response, fetch: get,
    caches: { open: vi.fn(async (name) => name.endsWith(':1') ? { match: async (key: string) => previous.get(key)?.clone() } : cache), delete: remove, keys: async () => ['starter-offline:/workspace/:1', 'starter-offline:/other/:0', 'other-app'] },
    self: {
      registration: { scope }, addEventListener, navigator: { language: 'en-US' },
      clients: { claim },
      skipWaiting: vi.fn(),
    },
  });
  function dispatch(type: string, properties: Record<string, unknown> = {}) {
    let pending: Promise<unknown> | undefined;
    let response: Promise<Response> | undefined;
    listeners.get(type)!({
      ...properties,
      waitUntil: (value: Promise<unknown>) => { pending = value; },
      respondWith: (value: Promise<Response>) => { response = value; },
    } as never);
    return { pending, response };
  }
  const navigate = (href: string, overrides: Record<string, string> = {}) => dispatch('fetch', {
    request: { method: 'GET', mode: 'navigate', destination: 'document', url: new URL(href, scope).href, ...overrides },
  }).response;
  return { scope, cache, get, remove, dispatch, navigate, previous, claim };
}

test('warm-up stores one credentialless public file and activates only its own cache version', async () => {
  const { scope, cache, get, remove, dispatch } = setup();
  get.mockResolvedValueOnce(new Response(offline, { headers: { 'Content-Type': 'text/html' } }));
  await dispatch('install').pending;
  expect(get).toHaveBeenCalledWith(scope + 'offline.html', { credentials: 'omit', redirect: 'error', cache: 'no-store' });
  expect(cache.put).toHaveBeenCalledTimes(1);
  expect(cache.put.mock.calls[0]?.[0]).toBe(scope + 'offline.html');
  await dispatch('activate').pending;
  expect(remove.mock.calls).toEqual([['starter-offline:/workspace/:1']]);
  await dispatch('message', { data: 'warm-offline-page' }).pending;
  expect(get).toHaveBeenCalledTimes(1);
});

test('only network failure on a known document uses the snapshot, never actual HTTP errors', async () => {
  const { scope, cache, get, navigate } = setup();
  for (const path of ['/unregistered', 'unknown', '../dashboard', '/api/v1/auth/session', 'offline.html', 'dashboard//']) {
    expect(navigate(path)).toBeUndefined();
  }
  expect(navigate('dashboard', { method: 'POST' })).toBeUndefined();
  expect(navigate('dashboard', { destination: 'iframe' })).toBeUndefined();
  expect(navigate('dashboard', { mode: 'cors' })).toBeUndefined();
  expect(get).not.toHaveBeenCalled();
  await cache.put(scope + 'offline.html', new Response(offline));
  const actualError = new Response('actual response', { status: 404 });
  get.mockResolvedValueOnce(actualError);
  expect(await navigate('dashboard')).toBe(actualError);
  const gatewayError = new Response('actual gateway response', { status: 503 });
  get.mockResolvedValueOnce(gatewayError);
  expect(await navigate('users')).toBe(gatewayError);
  get.mockRejectedValueOnce(new TypeError('network offline'));
  const fallback = await navigate('dashboard/?lang=id');
  expect(fallback?.status).toBe(503);
  expect(fallback?.headers.get('X-Robots-Tag')).toContain('noindex');
  const html = await fallback?.text();
  expect(html).toContain('<html data-offline-fallback="controlled">');
  expect(html).toContain('href="/workspace/login?lang=id"');
});

test('an incomplete update preserves the previous public snapshot until warm-up succeeds', async () => {
  const { scope, cache, get, remove, dispatch, navigate, previous, claim } = setup();
  previous.set(scope + 'offline.html', new Response(offline.replace('public-v3', 'public-v1').replace(/<script>[\s\S]*?<\/script>/g, '')));
  get.mockResolvedValueOnce(new Response('<title>Unexpected</title>', { headers: { 'Content-Type': 'text/html' } }));
  await dispatch('install').pending;
  await dispatch('activate').pending;
  expect(cache.put).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  expect(claim).toHaveBeenCalled();
  get.mockRejectedValueOnce(new TypeError('network offline'));
  expect((await navigate('dashboard'))?.status).toBe(503);
  get.mockResolvedValueOnce(new Response(offline, { headers: { 'Content-Type': 'text/html' } }));
  await dispatch('message', { data: 'warm-offline-page' }).pending;
  expect(cache.put).toHaveBeenCalledTimes(1);
  expect(remove.mock.calls).toEqual([['starter-offline:/workspace/:1']]);
});

test('both offline scripts are hash-pinned at all four delivery points', () => {
  const scripts = [...offline.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(2);
  const deliveries = [source, ...[
    '../../vite.config.ts',
    '../../../scripts/local-http-router.php',
    '../../../docker/nginx/portal-routes.conf',
  ].map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'))];
  for (const delivery of deliveries) {
    const scriptSources = /script-src ([^;]+);/.exec(delivery)?.[1];
    for (const [, script] of scripts) {
      const hash = createHash('sha256').update(script!).digest('base64');
      expect(scriptSources).toContain(`'sha256-${hash}'`);
    }
  }
});

test('the portal document pins the inline language bootstrap in production CSP', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const nginx = readFileSync(new URL('../../../docker/nginx/portal-document-headers.conf', import.meta.url), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  expect(script).toBeDefined();
  const hash = createHash('sha256').update(script!).digest('base64');
  expect(nginx).toContain(`script-src 'self' 'sha256-${hash}'`);
});
