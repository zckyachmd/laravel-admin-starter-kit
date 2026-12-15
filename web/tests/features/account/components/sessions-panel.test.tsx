import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { SessionsPanel } from '@/features/account/components/sessions-panel';

test.each([
  ['en', 'Recent sessions', 'Loading sessions…', 'Refresh sessions'],
  ['id', 'Sesi terbaru', 'Memuat sesi…', 'Muat ulang sesi'],
] as const)('renders a named sessions section and localized loading status in %s', (locale, heading, loading, refresh) => {
  const markup = renderToStaticMarkup(
    <SessionsPanel locale={locale} controlsDisabled={false} revoking={false}
      expireSession={vi.fn()} runRevoke={vi.fn()} />,
  );

  expect(markup).toMatch(/<section class="portal-panel" aria-labelledby="([^"]+)"><header[^>]+><h2 id="\1"/);
  expect(markup).toContain(`>${heading}</h2>`);
  expect(markup).toContain(`<p role="status">${loading}</p>`);
  expect(markup).toContain(`>${refresh}</button></header>`);
  expect(markup).not.toContain('<ul');
});
