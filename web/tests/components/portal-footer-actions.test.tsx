import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { PortalFooterActions } from '@/components/portal-footer-actions';

test('links only to Service status with plain version text and no visible status label', () => {
  const markup = renderToStaticMarkup(
    <MemoryRouter><PortalFooterActions locale="id"
      statusHref="/portal/diagnostics?lang=id" status="unreachable" /></MemoryRouter>,
  );
  expect(markup).not.toContain("Bantuan");
  expect(markup).toContain('aria-label="Status layanan: Tidak tersedia"');
  expect(markup).toContain('href="/portal/diagnostics?lang=id"');
  expect(markup).toContain('class="sr-only" aria-live="polite">Status layanan: Tidak tersedia</span>');
  expect(markup).toContain('class="portal-service-dot" aria-hidden="true"></span></a>');
  expect(markup).toMatch(/class="portal-footer-version">V\. [^<]+<\/span>/);
  expect(markup).not.toContain('<button');
});
