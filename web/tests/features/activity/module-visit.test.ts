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

  trackModuleVisit(41, 'users', true);
  trackModuleVisit(41, 'users', true);
  trackModuleVisit(41, 'help', true);
  trackModuleVisit(42, 'users', true);
  expect(post).toHaveBeenCalledTimes(3);
  expect(post).toHaveBeenNthCalledWith(1, '/api/v1/activity/visits', {
    body: { module: 'users' }, params: { header: { 'X-XSRF-TOKEN': 'test/csrf' } }, redirect: 'error', keepalive: true,
  });
  vi.advanceTimersByTime(5 * 60 * 1000);
  trackModuleVisit(41, 'users', true);
  expect(post).toHaveBeenCalledTimes(4);
});

test('does not send while loading, offline, or missing the session cookie; failed requests do not retry', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  trackModuleVisit(43, 'settings', false);
  vi.stubGlobal('navigator', { onLine: false });
  trackModuleVisit(43, 'settings', true);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { cookie: '' });
  trackModuleVisit(43, 'settings', true);
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=%' });
  trackModuleVisit(43, 'settings', true);
  expect(post).not.toHaveBeenCalled();
  vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=test' });
  post.mockRejectedValue(new Error('unavailable'));
  trackModuleVisit(43, 'settings', true);
  await Promise.resolve();
  trackModuleVisit(43, 'settings', true);
  expect(post).toHaveBeenCalledTimes(1);
});
