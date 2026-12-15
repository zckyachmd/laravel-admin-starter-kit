import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PortalFooterActions } from '@/components/portal-footer-actions';

test('announces service status without making it a link or button', () => {
  const markup = renderToStaticMarkup(<PortalFooterActions locale="id" status="unreachable" />);
  expect(markup).toContain('role="status" data-service-status="unreachable"');
  expect(markup).toContain('class="sr-only">Status layanan: Tidak tersedia</span>');
  expect(markup).toMatch(/class="portal-footer-version">V\. [^<]+<\/span>/);
  expect(markup).not.toMatch(/<a\b|<button|tabindex/);
});
