import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { StatusHistory } from '@/features/users/components/status-history';

test.each([
  ['en', 'Status history', 'Loading status history…', 'Close history'],
  ['id', 'Riwayat status', 'Memuat riwayat status…', 'Tutup riwayat'],
] as const)('names the selected user and announces loading in %s', (locale, label, loading, close) => {
  const markup = renderToStaticMarkup(
    <StatusHistory id="history" user={{ id: 2, name: 'Example Member' }} locale={locale}
      expireSession={vi.fn()} close={vi.fn()} />,
  );
  expect(markup).toContain('aria-labelledby="history-title"');
  expect(markup).toContain(`tabindex="-1">${label} · Example Member</h2>`);
  expect(markup).toContain(`role="status">${loading}</p>`);
  expect(markup).toContain(`>${close}</button>`);
});
