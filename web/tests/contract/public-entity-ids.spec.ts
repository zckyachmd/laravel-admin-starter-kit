import { expect, test, type APIRequestContext } from '../cross-app-test';

const adminEmail = 'browser-fixture@example.test';
const memberEmail = 'browser-member@example.test';
const accept = { Accept: 'application/json' };
const uuidV7 = /^[a-f\d]{8}-[a-f\d]{4}-7[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;

async function csrfHeader(request: APIRequestContext) {
  const cookie = (await request.storageState()).cookies.find(({ name }) => name === 'XSRF-TOKEN');
  if (!cookie) throw new Error('Missing disposable fixture XSRF cookie.');
  return { 'X-XSRF-TOKEN': decodeURIComponent(cookie.value) };
}

async function signIn(request: APIRequestContext, email: string) {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Use the disposable cross-app fixture.');
  const csrf = await request.get('/api/v1/auth/csrf', { headers: accept });
  expect(csrf.status()).toBe(204);
  const response = await request.post('/api/v1/auth/login', {
    data: { email, password },
    headers: { ...accept, ...await csrfHeader(request) },
  });
  expect(response.status()).toBe(200);
}

interface SessionIdentity {
  id: string;
  active_team_id?: string | null;
  teams?: { id: string; name: string }[];
}

async function identity(request: APIRequestContext): Promise<SessionIdentity> {
  const response = await request.get('/api/v1/auth/session', { headers: accept });
  expect(response.status()).toBe(200);
  const payload: { data: SessionIdentity } = await response.json();
  expect(payload.data.id).toMatch(uuidV7);
  return payload.data;
}

test('Users directory and detail use the same UUIDv7 as the signed-in account', async ({ request }) => {
  await signIn(request, adminEmail);
  const session = await identity(request);
  const listing = await request.get('/api/v1/users', { headers: accept, params: { q: adminEmail } });
  expect(listing.status()).toBe(200);
  const body: { data: { id: string; email: string }[] } = await listing.json();
  expect(body.data.find(({ email }) => email === adminEmail)).toMatchObject({ id: session.id });
  for (const row of body.data) expect(row.id).toMatch(uuidV7);

  const detail = await request.get('/api/v1/users/' + session.id, { headers: accept });
  expect(detail.status()).toBe(200);
  expect(await detail.json()).toMatchObject({ data: { id: session.id, email: adminEmail } });
  expect((await request.get('/api/v1/users/1', { headers: accept })).status()).toBe(404);
});

test.describe('team references', () => {
  test.use({ teamWorkspaceFixture: true });

  test('selects a team with its public ID and keeps team directory scope intact', async ({ request, playwright, baseURL }) => {
    const admin = await playwright.request.newContext({ baseURL });
    let otherTeamId: string;
    try {
      await signIn(admin, adminEmail);
      const adminSession = await identity(admin);
      const otherTeam = adminSession.teams?.find(({ name }) => name === 'Other Fixture Team');
      if (!otherTeam) throw new Error('Application observer did not receive the separate fixture team.');
      expect(otherTeam.id).toMatch(uuidV7);
      otherTeamId = otherTeam.id;
    } finally {
      await admin.dispose();
    }

    await signIn(request, memberEmail);
    const member = await identity(request);
    expect(member.teams).toHaveLength(1);
    const team = member.teams?.[0];
    if (!team) throw new Error('Member has no eligible fixture team.');
    expect(team.id).toMatch(uuidV7);
    expect(team.id).not.toBe(otherTeamId);
    const selection = await request.put('/api/v1/auth/team', {
      data: { team_id: team.id },
      headers: { ...accept, ...await csrfHeader(request), 'X-Expected-Account': member.id },
    });
    expect(selection.status()).toBe(200);
    expect(await selection.json()).toMatchObject({ data: { active_team_id: team.id } });
    expect((await identity(request)).active_team_id).toBe(team.id);

    const roster = await request.get('/api/v1/teams/' + team.id + '/users', { headers: accept, params: { q: memberEmail } });
    expect(roster.status()).toBe(200);
    expect(await roster.json()).toMatchObject({ data: [expect.objectContaining({ id: member.id, email: memberEmail })] });
    expect((await request.get('/api/v1/teams/' + otherTeamId + '/users', { headers: accept })).status()).toBe(404);
    expect((await request.get('/api/v1/teams/1/users', { headers: accept })).status()).toBe(404);
  });
});
