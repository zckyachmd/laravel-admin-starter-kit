import { expect, test, type APIRequestContext, type APIResponse } from '../cross-app-test';
import type { operations } from '../../src/lib/api/generated/v1';

const uuidV7 = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

type UsersList = operations['listPortalUsers']['responses'][200]['content']['application/json'];
type UsersValidation = operations['listPortalUsers']['responses'][422]['content']['application/json'];
type ExportResponse = operations['createUserDirectoryExport']['responses'][202]['content']['application/json'];
type ExportRequest = operations['createUserDirectoryExport']['requestBody']['content']['application/json'];

const adminEmail = 'browser-fixture@example.test';
const jsonHeaders = { Accept: 'application/json' };

async function xsrf(request: APIRequestContext) {
  const token = (await request.storageState()).cookies.find(({ name }) => name === 'XSRF-TOKEN');
  if (!token) throw new Error('Expected a first-party XSRF cookie in the disposable fixture.');
  return { 'X-XSRF-TOKEN': decodeURIComponent(token.value) };
}

async function signIn(request: APIRequestContext) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const csrf = await request.get('/api/v1/auth/csrf', { headers: jsonHeaders });
  expect(csrf.status()).toBe(204);
  const response = await request.post('/api/v1/auth/login', {
    data: { email: adminEmail, password },
    headers: { ...jsonHeaders, ...await xsrf(request) },
  });
  expect(response.status()).toBe(200);
}

function expectJsonResponse(response: APIResponse, status: number) {
  expect(response.status()).toBe(status);
  expect(response.headers()['content-type']).toContain('application/json');
  expect(response.headers()['x-request-id']).toMatch(/^[a-f0-9]{32}$/);
}

test('authenticated Users directory serves the numbered data and meta envelope', async ({ request }) => {
  await signIn(request);
  const first = await request.get('/api/v1/users', { params: { page: 1, per_page: 1, q: 'Browser Fixture', sort: 'name_asc' }, headers: jsonHeaders });
  expectJsonResponse(first, 200);
  const body: UsersList = await first.json();
  expect(Object.keys(body).sort()).toEqual(['data', 'meta']);
  expect(body.data).toEqual([expect.objectContaining({
    id: expect.stringMatching(uuidV7), name: 'Browser Fixture Admin', email: adminEmail,
    is_admin: true, is_disabled: false,
  })]);
  expect(body.meta).toMatchObject({
    current_page: 1, last_page: 2, per_page: 1, total: 2,
    stats: { total: 4, active: 4, disabled: 0, requires_setup: 0 },
    can_change_status: true,
  });
  expect(body.meta.next_cursor).toBeUndefined();

  const next = await request.get('/api/v1/users', { params: { page: 2, per_page: 1, q: 'Browser Fixture', sort: 'name_asc' }, headers: jsonHeaders });
  expectJsonResponse(next, 200);
  const secondPage: UsersList = await next.json();
  expect(secondPage.meta.current_page).toBe(2);
  expect(secondPage.data).toEqual([expect.objectContaining({ name: 'Browser Fixture Member' })]);
});

test('invalid Users pagination returns JSON field errors and its own request ID', async ({ request }) => {
  await signIn(request);
  const invalid = () => request.get('/api/v1/users', {
    params: { page: 0, per_page: 51 },
    headers: jsonHeaders,
  });
  const response = await invalid();
  expectJsonResponse(response, 422);
  const body: UsersValidation = await response.json();
  expect(Object.keys(body).sort()).toEqual(['errors', 'message']);
  expect(body.message).toMatch(/\S/);
  expect(Object.keys(body.errors).sort()).toEqual(['page', 'per_page']);
  expect(body.errors.page).toEqual([expect.stringMatching(/\S/)]);
  expect(body.errors.per_page).toEqual([expect.stringMatching(/\S/)]);
  const second = await invalid();
  expectJsonResponse(second, 422);
  expect(second.headers()['x-request-id']).not.toBe(response.headers()['x-request-id']);
});

test.describe('authorized export acceptance against the disposable queue', () => {
  test.use({ directoryExportFixture: true });

  test('queues a private export and returns the 202 resource envelope', async ({ request }) => {
    await signIn(request);
    const session = await request.get('/api/v1/auth/session', { headers: jsonHeaders });
    expectJsonResponse(session, 200);
    const { data: { id } } = await session.json();
    expect(id).toMatch(uuidV7);
    const data = { format: 'csv', q: 'Browser Fixture', columns: ['name', 'account_status'] } satisfies ExportRequest;
    const response = await request.post('/api/v1/users/exports', {
      data,
      headers: { ...jsonHeaders, ...await xsrf(request), 'X-Expected-Account': String(id) },
    });
    expectJsonResponse(response, 202);
    const queued: ExportResponse = await response.json();
    expect(queued.data.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(queued.data.expires_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    const expected = { data: {
      id: queued.data.id, format: 'csv', status: 'queued', row_count: null, failure: null,
      expires_at: queued.data.expires_at,
    } } satisfies ExportResponse;
    expect(queued).toEqual(expected);
    const stored = await request.get('/api/v1/users/exports/' + queued.data.id, { headers: jsonHeaders });
    expectJsonResponse(stored, 200);
    expect(await stored.json()).toEqual(queued);
  });
});
