import { fixtureId } from '../../support/fixture-id';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { trackModuleVisit } from '@/features/activity/module-visit';

const post = vi.spyOn(api, 'POST');

afterEach(() => {
  post.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('sends once per actor and module before requests settle and does not include location data', () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test%2Fcsrf', location: 'https://example.test/?secret=sample#footer' });
  vi.useFakeTimers();
  post.mockImplementation(() => new Promise(() => undefined));

  trackModuleVisit(fixtureId(41), { module: 'users', scope: 'instance' }, true);
  trackModuleVisit(fixtureId(41), { module: 'users', scope: 'instance' }, true);
  trackModuleVisit(fixtureId(41), { module: 'help', scope: 'instance' }, true);
  trackModuleVisit(fixtureId(42), { module: 'users', scope: 'instance' }, true);
  expect(post).toHaveBeenCalledTimes(3);
  expect(post).toHaveBeenNthCalledWith(1, '/api/v1/activity/visits', {
    body: { module: 'users' }, params: { header: { 'X-XSRF-TOKEN': 'test/csrf' } }, redirect: 'error', keepalive: true,
  });
  vi.advanceTimersByTime(5 * 60 * 1000);
  trackModuleVisit(fixtureId(41), { module: 'users', scope: 'instance' }, true);
  expect(post).toHaveBeenCalledTimes(4);
});

test('does not send while loading, offline, or missing the session cookie; failed requests do not retry', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  trackModuleVisit(fixtureId(43), { module: 'settings', scope: 'instance' }, false);
  vi.stubGlobal('navigator', { onLine: false });
  trackModuleVisit(fixtureId(43), { module: 'settings', scope: 'instance' }, true);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: '' });
  trackModuleVisit(fixtureId(43), { module: 'settings', scope: 'instance' }, true);
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=%' });
  trackModuleVisit(fixtureId(43), { module: 'settings', scope: 'instance' }, true);
  expect(post).not.toHaveBeenCalled();
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  post.mockRejectedValue(new Error('unavailable'));
  trackModuleVisit(fixtureId(43), { module: 'settings', scope: 'instance' }, true);
  await Promise.resolve();
  trackModuleVisit(fixtureId(43), { module: 'settings', scope: 'instance' }, true);
  expect(post).toHaveBeenCalledTimes(1);
});

test('uses the route scope and keeps deduplication separate per active team', () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  post.mockImplementation(() => new Promise(() => undefined));
  const users = { module: 'users', scope: 'active-team' } as const;
  trackModuleVisit(fixtureId(49), users, true, fixtureId(1));
  trackModuleVisit(fixtureId(49), users, true, fixtureId(1));
  trackModuleVisit(fixtureId(49), users, true, fixtureId(2));
  trackModuleVisit(fixtureId(49), { module: 'settings', scope: 'instance' }, true, fixtureId(2));
  trackModuleVisit(fixtureId(49), users, true);
  expect(post).toHaveBeenCalledTimes(4);
  expect(post).toHaveBeenNthCalledWith(1, '/api/v1/teams/{team}/activity/visits',
    expect.objectContaining({ params: expect.objectContaining({ path: { team: fixtureId(1) } }) }));
  expect(post).toHaveBeenNthCalledWith(2, '/api/v1/teams/{team}/activity/visits',
    expect.objectContaining({ params: expect.objectContaining({ path: { team: fixtureId(2) } }) }));
  expect(post).toHaveBeenNthCalledWith(3, '/api/v1/activity/visits',
    expect.objectContaining({ body: { module: 'settings' } }));
  expect(post).toHaveBeenNthCalledWith(4, '/api/v1/activity/visits',
    expect.objectContaining({ body: { module: 'users' } }));
});
