import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { Workspace } from '../../../app/portal-workspace';

test('renders the localized directory from URL filters inside the workspace', () => {
  const markup = renderToStaticMarkup(
    <MemoryRouter initialEntries={['/portal/users?lang=id&q=Example&status=disabled&page=3']}>
      <Workspace identity={{ id: 1, name: 'Example Admin', email: 'admin@example.test' }} locale="id"
        page="users" busy={false} signOut={vi.fn()} updateIdentity={vi.fn()} expireSession={vi.fn()} passwordChanged={vi.fn()} />
    </MemoryRouter>,
  );

  expect(markup).toMatch(/<a aria-current="page"[^>]+href="\/portal\/users\?lang=id"/);
  expect(markup).not.toMatch(/<a aria-current="page"[^>]+href="\/portal\/dashboard/);
  expect(markup).toContain('href="/portal/dashboard?lang=id"');
  expect(markup).toContain('>Daftar Pengguna</h1>');
  expect(markup).toContain('>Akses peran</button>');
  expect(markup).toContain('>Aktivitas admin terbaru</button>');
  expect(markup).toContain('>Ekspor CSV</button>');
  expect(markup).toContain('>Riwayat impor</summary>');
  expect(markup).toContain('>Pratinjau CSV pengguna</button>');
  expect(markup).not.toContain('>Validasi berkas</button>');
  expect(markup).toContain('role="search" aria-label="Daftar Pengguna"');
  expect(markup).toMatch(/<label[^>]*><span>Cari berdasarkan nama atau email<\/span><input[^>]*value="Example"/);
  expect(markup).toContain('<option value="disabled" selected="">Nonaktif</option>');
  expect(markup).toContain('<p role="status">Memuat pengguna…</p>');
});
