import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { PortalFooterActions } from '@/components/portal-footer-actions';

afterEach(() => vi.unstubAllEnvs());

function renderFooter() {
  return renderToStaticMarkup(
    <MemoryRouter><PortalFooterActions locale="id" helpHref="/help" /></MemoryRouter>,
  );
}

test('renders the configured version inline and leaves Help as the only action', () => {
  vi.stubEnv('VITE_APP_VERSION', '1.2.3');
  const markup = renderFooter();
  expect(markup).toContain('<span class="portal-footer-version">Versi 1.2.3</span>');
  expect(markup).toContain('href="/help"');
  expect(markup).not.toContain('<button');
});

test('does not invent a version when release metadata is missing', () => {
  vi.stubEnv('VITE_APP_VERSION', undefined);
  expect(renderFooter()).toContain('Versi tidak tersedia');
});
