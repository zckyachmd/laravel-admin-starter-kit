import { fixtureId } from '../support/fixture-id';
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

test('offline documents recognize valid scoped User and Team details, but not invalid IDs', async () => {
  const { scope, cache, get, navigate } = setup();
  await cache.put(scope + 'offline.html', new Response(offline));
  const online = new Response('upstream status', { status: 404 });
  get.mockResolvedValueOnce(online);
  expect(await navigate(`users/${fixtureId(7)}`)).toBe(online);
  const team = `teams/${fixtureId(19)}`;
  for (const path of ['', `users/${fixtureId(7)}`, `users/${fixtureId(8)}/`, team, `${team}/access-requests`,
    `${team}/activity/`, `${team}/audit-trail`, `${team}/invitations`]) {
    get.mockRejectedValueOnce(new TypeError('network offline'));
    expect((await navigate(path))?.status).toBe(503);
  }
  for (const path of ['/workspace//', 'users/0', 'users/007', 'users/7', 'users/9007199254740992', 'users/99999999999999999', 'users/019b0000-0000-4000-8000-000000000008', `users/${fixtureId(42).toUpperCase()}`, `users/${fixtureId(7)}/history`, '/api/v1/users/7']) {
    expect(navigate(path)).toBeUndefined();
  }
  for (const path of ['teams/1', `teams/${fixtureId(19).toUpperCase()}`, `${team}/unknown`, `${team}/audit-trail/history`]) {
    expect(navigate(path)).toBeUndefined();
  }
});

test('the production document regex follows the generated routes and canonical detail IDs', () => {
  const gateway = readFileSync(new URL('../../../docker/nginx/portal-routes.conf', import.meta.url), 'utf8');
  const routes = readFileSync(new URL('../../src/route-tree.gen.ts', import.meta.url), 'utf8');
  const configured = gateway.match(/^location ~ "(\^.*)" \{$/m)?.[1];
  const fullPathInterface = routes.split('export interface FileRoutesByFullPath {')[1]?.split('}')[0] ?? '';
  const paths = [...fullPathInterface.matchAll(/^ {2}'([^']+)'/gm)].map((match) => match[1]!);
  expect(paths).toContain('/users/$userId');
  expect(paths).toContain('/teams/$teamId/audit-trail');
  expect(paths).toContain('/roles/$roleId/edit');
  expect(configured).toBeDefined();
  const eligible = new RegExp(configured!);
  for (const path of paths.filter((path) => path !== '/')) {
    const documentPath = path.replace(/\$(?:user|team)Id/g, fixtureId(42)).replace('$roleId', '42');
    expect(eligible.test(documentPath), documentPath).toBe(true);
    expect(eligible.test(documentPath + '/'), documentPath).toBe(true);
  }
  for (const path of ['/unregistered', '/roles/0/edit', '/roles/042/edit', '/roles/42', '/roles/42/unknown', '/users/7', '/users/019b0000-0000-4000-8000-000000000008', `/users/${fixtureId(42).toUpperCase()}`, '/users/0', '/users/007', '/users/7/history', '/api/v1/users/7', '/portal-assets/missing.css', '/teams/7', `/teams/${fixtureId(42).toUpperCase()}`, `/teams/${fixtureId(42)}/unrecognized`]) {
    expect(eligible.test(path), path).toBe(false);
  }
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
