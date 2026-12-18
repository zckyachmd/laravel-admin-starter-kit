import { fixtureId } from '../../support/fixture-id';
import { beforeEach, expect, test, vi } from 'vitest';
import { presentNotifications } from '@/features/notifications/notifications-api';

const { installation, csrfHeaders, post } = vi.hoisted(() => ({
  installation: vi.fn(), csrfHeaders: vi.fn(), post: vi.fn(),
}));
vi.mock('@/features/notifications/notification-installation', () => ({ notificationInstallation: installation }));
vi.mock('@/lib/api/csrf', () => ({ csrfHeaders }));
vi.mock('@/lib/api/client', () => ({ api: { POST: post } }));

const installation_id = '3e6e0000-40bb-4dad-9000-4c8e2b24b68a';

beforeEach(() => {
  vi.resetAllMocks();
  csrfHeaders.mockResolvedValue({});
  post.mockResolvedValue({ response: { ok: true }, data: { data: ['first'], receipt: 'b'.repeat(64) } });
});

test('claims for a single installation, only including the optional endpoint hash when present', async () => {
  const signal = new AbortController().signal;
  const endpoint_hash = 'a'.repeat(64);
  installation.mockResolvedValueOnce({ installation_id, endpoint_hash }).mockResolvedValueOnce({ installation_id });
  await expect(presentNotifications(['first'], signal, fixtureId(9), () => true)).resolves.toMatchObject({ ids: ['first'] });
  expect(post).toHaveBeenCalledWith('/api/v1/teams/{team}/notifications/presentation', expect.objectContaining({
    body: { notification_ids: ['first'], installation_id, endpoint_hash },
    params: { header: {}, path: { team: fixtureId(9) } },
  }));
  await presentNotifications(['first'], signal, undefined, () => true);
  expect(post).toHaveBeenCalledWith('/api/v1/notifications/presentation', expect.objectContaining({
    body: { notification_ids: ['first'], installation_id },
  }));
});

test('does not claim while blurred or aborted during the asynchronous XSRF guard', async () => {
  const controller = new AbortController();
  let visible = true;
  installation.mockResolvedValue({ installation_id });
  csrfHeaders.mockImplementationOnce(async () => { visible = false; return {}; });
  await expect(presentNotifications(['first'], controller.signal, undefined, () => visible)).resolves.toBeUndefined();
  visible = true;
  csrfHeaders.mockImplementationOnce(async () => { controller.abort(); return {}; });
  await expect(presentNotifications(['first'], controller.signal, undefined, () => visible)).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
});

test('does not claim with an unknown subscription state', async () => {
  installation.mockRejectedValue(new Error('Subscription lookup failed'));
  await expect(presentNotifications(['first'], new AbortController().signal, undefined, () => true)).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
});

test('explicit display acknowledgement reuses the same device and CSRF without another read', async () => {
  const signal = new AbortController().signal;
  installation.mockResolvedValue({ installation_id });
  const claim = await presentNotifications(['first'], signal, fixtureId(9), () => true);
  expect(post).toHaveBeenCalledTimes(1);
  await claim?.acknowledge();
  expect(csrfHeaders).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenLastCalledWith('/api/v1/teams/{team}/notifications/presentation', expect.objectContaining({
    keepalive: true,
    body: { notification_ids: ['first'], installation_id, receipt: 'b'.repeat(64) },
  }));
});
