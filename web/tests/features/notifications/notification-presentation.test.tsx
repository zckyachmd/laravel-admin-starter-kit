import { fixtureId } from '../../support/fixture-id';
import { renderToStaticMarkup } from 'react-dom/server';
import { PortalRouterFixture } from '../../support/portal-router-fixture';
import { expect, test, vi } from 'vitest';
import { NotificationMenu } from '@/features/notifications/notification-menu';
import type { NotificationInbox } from '@/features/notifications/use-notification-inbox';
import { WebPushControls } from '@/features/notifications/web-push-controls';

const now = '2026-12-17T09:12:00Z';
const feed = {
  data: [
    { id: 'unread-fixture', type: 'portal_access_request_submitted' as const, created_at: now, read_at: null },
    { id: 'read-fixture', type: 'portal_access_request_submitted' as const, created_at: now, read_at: now },
  ],
  meta: { unread_count: 1, next_cursor: null },
};

function panel(overrides: Partial<NotificationInbox> = {}, webPushEnabled = true) {
  const inbox: NotificationInbox = {
    scope: 'test-scope', feedVersion: 0, feed, webPushConfiguration: undefined, setWebPushConfiguration: vi.fn(),
    error: undefined, markFailed: false, realtimeStatus: 'not-expected', refresh: vi.fn(), markRead: vi.fn(), readPage: vi.fn(), opened: vi.fn(), ...overrides,
  };
  return renderToStaticMarkup(<PortalRouterFixture><NotificationMenu openDetail={() => undefined} accountId={fixtureId(1)} locale="id" inbox={inbox} webPushEnabled={webPushEnabled}
    reviewHref="/users?lang=id#users-access-requests" onNavigate={vi.fn()} /></PortalRouterFixture>);
}

test('renders whole destination links with visible status only on unread rows', () => {
  const markup = panel();
  expect(markup.match(/class="portal-notification-link"/g)).toHaveLength(2);
  expect(markup.match(/data-unread="true"/g)).toHaveLength(1);
  expect(markup.match(/class="portal-notification-read-state"/g)).toHaveLength(1);
  expect(markup).toContain('href="/users?lang=id#users-access-requests"');
  expect(markup).not.toMatch(/unread-dot|lucide-chevron|lucide-arrow/);
});

test('distinguishes a loaded empty inbox from a first read failure', () => {
  expect(panel({ feed: { data: [], meta: { unread_count: 0, next_cursor: null } } })).toContain('Belum ada notifikasi.');
  const failed = panel({ feed: undefined, error: 'failed' });
  expect(failed).toContain('Tidak bisa memuat notifikasi.');
  expect(failed).toContain('Coba lagi');
  expect(failed).not.toContain('Belum ada notifikasi.');
  expect(failed).not.toContain('portal-notification-skeleton');
});

test('a fresh device check is required before enrollment, without hiding inbox items', () => {
  const config = { enabled: true, public_key: 'synthetic-public-only', registered: false };
  const enabled = panel({ webPushConfiguration: config });
  const paused = panel({ webPushConfiguration: config }, false);
  expect(enabled).not.toContain('web-push-controls');
  expect(enabled.match(/class="portal-notification-link"/g)).toHaveLength(2);
  expect(paused).not.toContain('web-push-controls');
  expect(paused.match(/class="portal-notification-link"/g)).toHaveLength(2);
});

test('hides absent, server-disabled and already registered device states', () => {
  for (const configuration of [
    undefined,
    { enabled: false, public_key: null, registered: false },
    { enabled: true, public_key: 'synthetic-public-only', registered: true },
  ]) {
    const markup = renderToStaticMarkup(<WebPushControls accountId={fixtureId(1)} locale="en" configuration={configuration} setConfiguration={vi.fn()} />);
    expect(markup).toBe('');
  }
});
