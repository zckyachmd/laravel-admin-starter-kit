import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { workspacePaths } from '@/app/portal-paths';
import { acceptInvitation, consumeInvitationLocation, invitationToken, issueInvitation } from '@/features/invitations/api/invitation-api';

const fakeToken = 'a'.repeat(64);
const origin = 'https://portal.example.test';
const expiry = '2099-02-15T13:00:00Z';
const issued = (data: object, status = 201) => Response.json({ data }, { status });

function mockRequest(response: Response) {
  vi.stubGlobal('window', { location: { origin } });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=synthetic-csrf' });
  vi.spyOn(api, 'GET').mockResolvedValue({ response: new Response(null, { status: 204 }) });
  return vi.fn<typeof fetch>().mockResolvedValue(response);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('takes the fragment only on the invitation path and removes it before rendering', () => {
  const history = { state: { idx: 0 }, replaceState: vi.fn() };
  const hash = `#token=${fakeToken}`;
  expect(consumeInvitationLocation({ pathname: workspacePaths.login, search: '', hash }, history)).toBeUndefined();
  expect(history.replaceState).not.toHaveBeenCalled();
  expect(consumeInvitationLocation({
    pathname: workspacePaths.invitation, search: '?lang=id&unrelated=value', hash,
  }, history)).toBe(fakeToken);
  expect(history.replaceState).toHaveBeenCalledWith(history.state, '', workspacePaths.invitation + '?lang=id');
});

test('rejects missing, repeated or non-hex invitation fragments', () => {
  expect(invitationToken('')).toBeUndefined();
  expect(invitationToken('#token=not-a-token')).toBeUndefined();
  expect(invitationToken(`#token=${fakeToken}&token=${fakeToken}`)).toBeUndefined();
});

test('email posts only the chosen channel and never returns a link to the operator', async () => {
  const request = mockRequest(issued({ expires_at: expiry, delivery: 'preview_log', url: `${origin}${workspacePaths.invitation}#token=${fakeToken}` }));
  vi.stubGlobal('fetch', request);
  await expect(issueInvitation(45, 'email')).resolves.toEqual({ expiresAt: Date.parse(expiry), delivery: 'preview_log' });
  expect(request).toHaveBeenCalledWith('/api/v1/users/45/invitation', expect.objectContaining({
    body: '{"channel":"email"}',
    headers: expect.objectContaining({ 'X-XSRF-TOKEN': 'synthetic-csrf' }),
  }));
});

test.each(['email', undefined] as const)('email trusts only an explicit delivery state (%s)', async (delivery) => {
  vi.stubGlobal('fetch', mockRequest(issued({ expires_at: expiry, delivery })));
  await expect(issueInvitation(45, 'email')).resolves.toEqual({ expiresAt: Date.parse(expiry), delivery });
});

test('link issues link only and allows the current origin and portal path', async () => {
  const url = `${origin}${workspacePaths.invitation}#token=${fakeToken}`;
  const request = mockRequest(issued({ expires_at: expiry, url }));
  vi.stubGlobal('fetch', request);
  await expect(issueInvitation(45, 'link')).resolves.toEqual({ expiresAt: Date.parse(expiry), url });
  expect(request).toHaveBeenCalledWith('/api/v1/users/45/invitation', expect.objectContaining({
    body: '{"channel":"link"}',
  }));
  expect(request).toHaveBeenCalledTimes(1);
});

test('refuses to copy a URL for an unrelated origin', async () => {
  vi.stubGlobal('fetch', mockRequest(issued({ expires_at: expiry, url: `https://other.example.test${workspacePaths.invitation}#token=${fakeToken}` })));
  await expect(issueInvitation(45, 'link')).rejects.toMatchObject({ status: 502 });
});

test('accept submits password confirmation with the token and does not start a session', async () => {
  const password = { password: 'test-only-new-password', password_confirmation: 'test-only-new-password' };
  const request = mockRequest(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', request);
  await expect(acceptInvitation(fakeToken, password)).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledWith('/api/v1/auth/accept-invitation', expect.objectContaining({
    body: JSON.stringify({ token: fakeToken, ...password }), referrerPolicy: 'no-referrer', cache: 'no-store',
  }));
  expect(request).toHaveBeenCalledTimes(1);
});

test('validation distinguishes a stale invitation from password errors without rendering backend text', async () => {
  const password = { password: 'test-only-new-password', password_confirmation: 'test-only-new-password' };
  vi.stubGlobal('fetch', mockRequest(Response.json({ errors: { token: ['Untrusted detail'] } }, { status: 422 })));
  await expect(acceptInvitation(fakeToken, password)).rejects.toMatchObject({ status: 422, field: 'token' });
  vi.stubGlobal('fetch', mockRequest(Response.json({ errors: { password: ['Untrusted detail'] } }, { status: 422 })));
  await expect(acceptInvitation(fakeToken, password)).rejects.toMatchObject({ status: 422, field: 'password' });
});
