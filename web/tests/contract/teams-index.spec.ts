import { expect, test, type APIRequestContext } from '../cross-app-test';

const accept = { Accept: 'application/json' };
const uuidV7 = /^[a-f\d]{8}-[a-f\d]{4}-7[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
type TeamIndexRow = {
  id: string;
  name: string;
  description: string | null;
  owner: { id: string; name: string } | null;
  member_count: number;
};

async function csrf(request: APIRequestContext) {
  const cookie = (await request.storageState()).cookies.find(({ name }) => name === 'XSRF-TOKEN');
  if (!cookie) throw new Error('Expected the disposable fixture CSRF cookie.');
  return { 'X-XSRF-TOKEN': decodeURIComponent(cookie.value) };
}

async function signIn(request: APIRequestContext, email: string) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  expect((await request.get('/api/v1/auth/csrf', { headers: accept })).status()).toBe(204);
  expect((await request.post('/api/v1/auth/login', {
    data: { email, password }, headers: { ...accept, ...await csrf(request) },
  })).status()).toBe(200);
  const session = await request.get('/api/v1/auth/session', { headers: accept });
  expect(session.status()).toBe(200);
  const { data }: { data: { id: string; name: string } } = await session.json();
  return { id: data.id, name: data.name };
}

test.use({ teamWorkspaceFixture: true });

test('Teams Index creates an owned UUIDv7 team and sorts actual owners and member counts', async ({ request }) => {
  const actor = await signIn(request, 'browser-fixture@example.test');
  const body = { name: 'Index verification team', description: 'Synthetic team created through the real web API.' };
  const listing = '/api/v1/teams';
  const initial = await request.get(listing, { headers: accept });
  expect(initial.status()).toBe(200);
  const initialBody: { data: TeamIndexRow[]; meta: { can_create: boolean } } = await initial.json();
  expect(initialBody).toMatchObject({
    meta: { can_create: true },
    data: expect.arrayContaining([expect.objectContaining({ name: 'Other Fixture Team', owner: null })]),
  });
  const observerTeam = initialBody.data.find(({ name }) => name === 'Other Fixture Team');
  if (!observerTeam) throw new Error('Expected an observed fixture team without a membership.');
  const observerTabs = await request.get(`/api/v1/teams/${observerTeam.id}/workspace-navigation`, { headers: accept });
  expect(observerTabs.status()).toBe(200);
  expect(await observerTabs.json()).toEqual({ data: { access_requests: false, activity: false, audit_trail: false, invitations: false } });

  const creation = await request.post(listing, {
    data: body, headers: { ...accept, ...await csrf(request), 'X-Expected-Account': actor.id },
  });
  expect(creation.status()).toBe(201);
  const { data: created }: { data: TeamIndexRow } = await creation.json();
  expect(created).toMatchObject({ ...body, id: expect.stringMatching(uuidV7), owner: actor, member_count: 1 });

  const duplicate = await request.post(listing, {
    data: { ...body, name: '  INDEX VERIFICATION TEAM  ' },
    headers: { ...accept, ...await csrf(request), 'X-Expected-Account': actor.id },
  });
  expect(duplicate.status()).toBe(422);
  expect(await duplicate.json()).toMatchObject({ errors: { name: expect.any(Array) } });

  for (const sort of ['owner_asc', 'owner_desc']) {
    const response = await request.get(listing, { headers: accept, params: { sort } });
    expect(response.status()).toBe(200);
    const { data }: { data: TeamIndexRow[] } = await response.json();
    expect(data[0]?.id).toBe(created.id);
    expect(data.at(-1)?.owner).toBeNull();
  }
  const byMembers = await request.get(listing, { headers: accept, params: { sort: 'members_desc' } });
  expect(byMembers.status()).toBe(200);
  const { data }: { data: TeamIndexRow[] } = await byMembers.json();
  const counts = data.map(({ member_count }) => member_count);
  expect(new Set(counts).size).toBeGreaterThan(1);
  expect(counts).toEqual(counts.toSorted((a, b) => b - a));

  const memberTabs = await request.get(`/api/v1/teams/${created.id}/workspace-navigation`, { headers: accept });
  expect(memberTabs.status()).toBe(200);
  expect(await memberTabs.json()).toMatchObject({
    data: { access_requests: expect.any(Boolean), activity: true, audit_trail: expect.any(Boolean) },
  });
  const untouched = await request.get('/api/v1/auth/session', { headers: accept });
  expect(await untouched.json()).toMatchObject({ data: { active_team_id: null } });
  const selection = await request.put('/api/v1/auth/team', {
    data: { team_id: created.id }, headers: { ...accept, ...await csrf(request), 'X-Expected-Account': actor.id },
  });
  expect(selection.status()).toBe(200);
  expect(await selection.json()).toMatchObject({ data: { active_team_id: created.id } });
  const roster = await request.get(`/api/v1/teams/${created.id}/users`, { headers: accept });
  expect(roster.status()).toBe(200);
  expect(await roster.json()).toMatchObject({ data: [expect.objectContaining({ id: actor.id, name: actor.name })] });
});
