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

  trackModuleVisit(41, { module: 'users', scope: 'instance' }, true);
  trackModuleVisit(41, { module: 'users', scope: 'instance' }, true);
  trackModuleVisit(41, { module: 'help', scope: 'instance' }, true);
  trackModuleVisit(42, { module: 'users', scope: 'instance' }, true);
  expect(post).toHaveBeenCalledTimes(3);
  expect(post).toHaveBeenNthCalledWith(1, '/api/v1/activity/visits', {
    body: { module: 'users' }, params: { header: { 'X-XSRF-TOKEN': 'test/csrf' } }, redirect: 'error', keepalive: true,
  });
  vi.advanceTimersByTime(5 * 60 * 1000);
  trackModuleVisit(41, { module: 'users', scope: 'instance' }, true);
  expect(post).toHaveBeenCalledTimes(4);
});

test('does not send while loading, offline, or missing the session cookie; failed requests do not retry', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  trackModuleVisit(43, { module: 'settings', scope: 'instance' }, false);
  vi.stubGlobal('navigator', { onLine: false });
  trackModuleVisit(43, { module: 'settings', scope: 'instance' }, true);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: '' });
  trackModuleVisit(43, { module: 'settings', scope: 'instance' }, true);
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=%' });
  trackModuleVisit(43, { module: 'settings', scope: 'instance' }, true);
  expect(post).not.toHaveBeenCalled();
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  post.mockRejectedValue(new Error('unavailable'));
  trackModuleVisit(43, { module: 'settings', scope: 'instance' }, true);
  await Promise.resolve();
  trackModuleVisit(43, { module: 'settings', scope: 'instance' }, true);
  expect(post).toHaveBeenCalledTimes(1);
});

test('uses the route scope and keeps deduplication separate per active team', () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  post.mockImplementation(() => new Promise(() => undefined));
  const users = { module: 'users', scope: 'active-team' } as const;
  trackModuleVisit(49, users, true, 1);
  trackModuleVisit(49, users, true, 1);
  trackModuleVisit(49, users, true, 2);
  trackModuleVisit(49, { module: 'settings', scope: 'instance' }, true, 2);
  trackModuleVisit(49, users, true);
  expect(post).toHaveBeenCalledTimes(4);
  expect(post).toHaveBeenNthCalledWith(1, '/api/v1/teams/{team}/activity/visits',
    expect.objectContaining({ params: expect.objectContaining({ path: { team: 1 } }) }));
  expect(post).toHaveBeenNthCalledWith(2, '/api/v1/teams/{team}/activity/visits',
    expect.objectContaining({ params: expect.objectContaining({ path: { team: 2 } }) }));
  expect(post).toHaveBeenNthCalledWith(3, '/api/v1/activity/visits',
    expect.objectContaining({ body: { module: 'settings' } }));
  expect(post).toHaveBeenNthCalledWith(4, '/api/v1/activity/visits',
    expect.objectContaining({ body: { module: 'users' } }));
});
