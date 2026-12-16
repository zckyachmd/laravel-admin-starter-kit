import { renderToReadableStream } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { Workspace } from '@/app/portal-workspace';
import { usePreferences } from '@/features/account/hooks/use-preferences';

vi.mock('@/features/account/hooks/use-preferences', { spy: true });

test('renders the localized directory from URL filters inside the workspace', async () => {
  vi.mocked(usePreferences).mockReturnValueOnce({
    preferences: { locale: 'id', theme: 'system' }, theme: 'system', themeAnimating: false, themeSaving: false, selectTheme: vi.fn(), loadError: undefined, retry: vi.fn(), save: vi.fn(),
  });
  const stream = await renderToReadableStream(
    <MemoryRouter initialEntries={['/users?lang=id&q=Example&status=disabled&page=3']}>
      <Workspace identity={{ id: 1, name: 'Example Admin', email: 'admin@example.test' }} locale="id"
        page="users" busy={false} signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} />
    </MemoryRouter>,
  );

  await stream.allReady;
  const markup = await new Response(stream).text();

  expect(markup).toMatch(/<a aria-current="page"[^>]+href="\/users\?lang=id"/);
  expect(markup).not.toMatch(/<a aria-current="page"[^>]+href="\/dashboard/);
  expect(markup).toContain('href="/dashboard?lang=id"');
  expect(markup).toContain('>Daftar Pengguna</h1>');
  expect(markup).toContain('>Akses peran</button>');
  expect(markup).toContain('href="/activity?lang=id"');
  expect(markup).not.toContain('id="users-activity"');
  expect(markup).toContain('>Ekspor CSV</button>');
  expect(markup).not.toContain('>Riwayat impor</summary>');
  expect(markup).not.toContain('>Pratinjau CSV pengguna</button>');
  expect(markup).not.toContain('>Validasi berkas</button>');
  expect(markup).toContain('role="search" aria-label="Daftar Pengguna"');
  expect(markup).toMatch(/<label[^>]*><span>Cari berdasarkan nama atau email<\/span><input[^>]*value="Example"/);
  expect(markup).toContain('<option value="disabled" selected="">Nonaktif</option>');
  expect(markup).toContain('<p role="status">Memuat pengguna…</p>');
});
