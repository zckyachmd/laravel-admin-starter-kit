import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { PortalFooterActions } from '@/components/portal-footer-actions';

test('links to Help and Service status with plain version text and no visible status label', () => {
  const markup = renderToStaticMarkup(
    <MemoryRouter><PortalFooterActions locale="id" helpHref="/portal/help?lang=id"
      statusHref="/portal/diagnostics?lang=id" status="unreachable" /></MemoryRouter>,
  );
  expect(markup).toMatch(/href="\/portal\/help\?lang=id"[^>]*>Bantuan<\/a>/);
  expect(markup).toContain('aria-label="Status layanan: Tidak tersedia"');
  expect(markup).toContain('href="/portal/diagnostics?lang=id"');
  expect(markup).toContain('class="sr-only" aria-live="polite">Status layanan: Tidak tersedia</span>');
  expect(markup).toContain('class="portal-service-dot" aria-hidden="true"></span></a>');
  expect(markup).toContain('aria-hidden="true">·</span>');
  expect(markup).toMatch(/class="portal-footer-version">V\. [^<]+<\/span>/);
  expect(markup).not.toContain('<button');
});
