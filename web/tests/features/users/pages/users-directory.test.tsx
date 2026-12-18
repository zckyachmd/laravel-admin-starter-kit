import { renderToReadableStream } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { workspaceFixture } from '../../../support/workspace-fixture';
import { usePreferences } from '@/features/account/hooks/use-preferences';

vi.mock('@/features/account/hooks/use-preferences', { spy: true });

test('renders the localized directory from URL filters inside the workspace', async () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'id', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, coolingDown: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const stream = await renderToReadableStream(await workspaceFixture('/users?lang=id&q=Example&status=disabled&page=3', { locale: 'id' }));

  await stream.allReady;
  const markup = await new Response(stream).text();

  expect(markup).toMatch(/<a aria-current="page"[^>]+href="\/users\?lang=id"/);
  expect(markup).not.toMatch(/<a aria-current="page"[^>]+href="\/dashboard/);
  expect(markup).toContain('href="/dashboard?lang=id"');
  expect(markup).toContain('>Pengguna</h1>');
  expect(markup).not.toContain('>Akses peran</button>');
  expect(markup).toContain('href="/activity?lang=id"');
  expect(markup).not.toContain('id="users-activity"');
  // Export is not offered until server storage and permission have been confirmed.
  expect(markup).not.toContain('>Ekspor</button>');
  expect(markup).not.toContain('>Riwayat impor</summary>');
  expect(markup).not.toContain('>Pratinjau CSV pengguna</button>');
  expect(markup).not.toContain('>Validasi berkas</button>');
  expect(markup).toContain('role="search" aria-label="Pengguna"');
  expect(markup).toMatch(/<input[^>]*name="q"[^>]*value="Example"/);
  expect(markup).toContain('>Filter');
  expect(markup).toMatch(/role="status"[^>]*>Memuat pengguna…<\/p>/);
});
