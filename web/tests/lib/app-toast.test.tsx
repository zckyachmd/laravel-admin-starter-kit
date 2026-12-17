import { renderToStaticMarkup } from 'react-dom/server';
import { PortalRouterFixture } from '../support/portal-router-fixture';
import { afterEach, expect, test, vi } from 'vitest';
import { showAppToast } from '@/lib/app-toast';

const { toastMock } = vi.hoisted(() => ({ toastMock: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

afterEach(() => toastMock.mockClear());

test('leaves normal notices on the toaster timer and preserves icon and action slots', () => {
  const icon = <span aria-hidden="true">Icon</span>;
  const action = { label: 'View', onClick: vi.fn() };
  showAppToast('New notification', { icon, action });
  const [content, options] = toastMock.mock.calls[0]!;
  expect(content).toBe('New notification');
  expect(options).toMatchObject({ icon, action });
  expect(options.duration).toBeUndefined();
});

test('persistent notices have a dismiss button and no automatic timeout', () => {
  showAppToast('Keep this visible', { persistent: true });
  expect(toastMock.mock.calls[0]?.[1]).toMatchObject({
    duration: Infinity, closeButton: true, className: 'app-toast-persistent',
  });
});

test('a card without a button has an accessible link or action, without a chevron', () => {
  showAppToast('Export ready', { bodyAction: { to: '/reports' } });
  const [link, options] = toastMock.mock.calls[0]!;
  const markup = renderToStaticMarkup(<PortalRouterFixture>{link}</PortalRouterFixture>);
  expect(markup).toContain('href="/reports"');
  expect(markup).toContain('>Export ready</a>');
  expect(markup).not.toContain('svg');
  expect(options.action).toBeUndefined();

  showAppToast('Show details', { bodyAction: { run: vi.fn() } });
  const [button] = toastMock.mock.calls[1]!;
  expect(renderToStaticMarkup(button)).toContain('<button type="button"');
});
