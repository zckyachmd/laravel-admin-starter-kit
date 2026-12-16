import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { SessionsPanel } from '@/features/account/components/sessions-panel';

test.each([
  ['en', 'Devices and sessions', 'Loading sessions…', 'Refresh sessions'],
  ['id', 'Perangkat dan sesi', 'Memuat sesi…', 'Muat ulang sesi'],
] as const)('renders a named sessions section and localized loading status in %s', (locale, heading, loading, refresh) => {
  const markup = renderToStaticMarkup(
    <SessionsPanel locale={locale} controlsDisabled={false} revoking={false}
      expireSession={vi.fn()} runRevoke={vi.fn()} />,
  );

  expect(markup).toMatch(/<section class="ui-panel account-sessions" aria-labelledby="([^"]+)"/);
  expect(markup).toContain(`>${heading}</h2>`);
  expect(markup).toContain(`<p class="sr-only" role="status">${loading}</p>`);
  expect(markup).toContain(`>${refresh}</button></header>`);
  expect(markup.match(/data-slot="skeleton"/g)).toHaveLength(11);
  expect(markup).not.toContain('<ul');
});
