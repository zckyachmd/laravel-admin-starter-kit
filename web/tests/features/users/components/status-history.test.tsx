import { fixtureId } from '../../../support/fixture-id';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { StatusHistory } from '@/features/users/components/status-history';

test.each([
  ['en', 'Loading history…'],
  ['id', 'Memuat riwayat…'],
] as const)('announces on-demand history loading inside its parent dialog in %s', (locale, loading) => {
  const markup = renderToStaticMarkup(
    <StatusHistory id="history" user={{ id: fixtureId(2), name: 'Example Member' }} locale={locale} expireSession={vi.fn()} />,
  );
  expect(markup).toContain('id="history"');
  expect(markup).toMatch(new RegExp(`<p[^>]+role="status"[^>]*>${loading}</p>`));
  expect(markup).toContain('aria-busy="true"');
  expect(markup).not.toContain('<button');
});
