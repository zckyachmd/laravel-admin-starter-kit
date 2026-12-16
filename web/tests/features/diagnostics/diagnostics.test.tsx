import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { readDiagnostics } from '@/features/diagnostics/diagnostics-api';
import { Diagnostics } from '@/features/diagnostics/diagnostics-page';
import { api } from '@/lib/api/client';

afterEach(() => vi.restoreAllMocks());

test.each([
  ['en', 'Diagnostics', 'Check now', 'No check has run yet.'],
  ['id', 'Diagnostik', 'Periksa sekarang', 'Pemeriksaan belum dijalankan.'],
] as const)('renders an explicitly triggered check, not unverified results, in %s', (locale, heading, action, idle) => {
  const get = vi.spyOn(api, 'GET');
  const markup = renderToStaticMarkup(<Diagnostics locale={locale} expireSession={vi.fn()} />);
  expect(markup).toContain(heading);
  expect(markup).toContain(action);
  expect(markup).toContain(idle);
  expect(get).not.toHaveBeenCalled();
});

test('reads the typed diagnostic flags and retains authorization failures', async () => {
  const signal = new AbortController().signal;
  const get = vi.spyOn(api, 'GET');
  get.mockResolvedValueOnce({
    response: new Response(null, { status: 200 }),
    data: { data: { application: 'ok', database: 'not_checked' } },
  });
  get.mockResolvedValueOnce({ response: new Response(null, { status: 401 }), error: undefined });

  await expect(readDiagnostics(signal)).resolves.toEqual({ application: 'ok', database: 'not_checked' });
  expect(get).toHaveBeenCalledWith('/api/v1/diagnostics', { signal });
  await expect(readDiagnostics(signal)).rejects.toMatchObject({ status: 401 });
});
