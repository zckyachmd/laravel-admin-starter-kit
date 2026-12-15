import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { PortalFooterActions } from '@/components/portal-footer-actions';

test('links to Help and Service status without a version or fullscreen control', () => {
  const markup = renderToStaticMarkup(
    <MemoryRouter><PortalFooterActions locale="id" helpHref="/portal/help?lang=id"
      statusHref="/portal/diagnostics?lang=id" /></MemoryRouter>,
  );
  expect(markup).toMatch(/href="\/portal\/help\?lang=id"[^>]*>Bantuan<\/a>/);
  expect(markup).toMatch(/href="\/portal\/diagnostics\?lang=id"[^>]*>Status layanan<\/a>/);
  expect(markup).toContain('aria-hidden="true">·</span>');
  expect(markup).not.toContain('Versi');
  expect(markup).not.toContain('<button');
});
