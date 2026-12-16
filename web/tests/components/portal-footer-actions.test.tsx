import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PortalFooterActions } from '@/components/portal-footer-actions';

test('announces service status without making it a link or button', () => {
  const markup = renderToStaticMarkup(<PortalFooterActions locale="id" status="unreachable" />);
  expect(markup).toContain('role="status" data-service-status="degraded"');
  expect(markup).toContain('class="sr-only">Status layanan: Tidak tersedia</span>');
  expect(markup).not.toMatch(/<a\b|<button|tabindex/);
});

test.each([
  ['connected', 'not-expected', 'connected', 'Status layanan: Daring'],
  ['connected', 'connecting', 'checking', 'Status layanan: Memeriksa · Aplikasi: Daring · WebSocket: Menyambungkan'],
  ['connected', 'connected', 'connected', 'Status layanan: Daring · Aplikasi: Daring · WebSocket: Tersambung'],
  ['connected', 'unavailable', 'degraded', 'Status layanan: Terganggu · Aplikasi: Daring · WebSocket: Tidak tersedia'],
  ['unreachable', 'connected', 'degraded', 'Status layanan: Terganggu · Aplikasi: Tidak tersedia · WebSocket: Tersambung'],
  ['offline', 'unavailable', 'offline', 'Status layanan: Luring · Aplikasi: Luring · WebSocket: Tidak tersedia'],
] as const)('combines %s app and %s realtime status', (status, realtime, combined, label) => {
  const markup = renderToStaticMarkup(<PortalFooterActions locale="id" status={status} realtime={realtime} />);
  expect(markup).toContain(`data-service-status="${combined}"`);
  expect(markup).toContain(label);
});

test('shows only a supplied app release and hides the label when unconfigured', () => {
  expect(renderToStaticMarkup(<PortalFooterActions locale="en" status="connected" version="2.4.1" />)).toContain('V. 2.4.1');
  expect(renderToStaticMarkup(<PortalFooterActions locale="en" status="connected" />)).not.toContain('portal-footer-version');
});
