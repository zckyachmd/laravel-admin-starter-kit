import { fixtureId } from '../../../support/fixture-id';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { RoleEditor, RoleCatalogue, RoleManagement } from '@/features/users/components/role-management';

vi.mock('@/lib/portal-routing', () => ({
  PortalLink: ({ to, ...props }: import('react').ComponentPropsWithoutRef<'a'> & { to: string }) => <a href={to} {...props}/>,
}));

const system = { id: 1, name: 'Admin', permissions: ['users.view'], is_system: true, definition_revision: 0 };
const custom = { id: 2, name: 'Staff reviewer', permissions: [], is_system: false, definition_revision: 0 };

test('showing the access panel does not show add or edit before the server grants access', () => {
  const markup = renderToStaticMarkup(<RoleManagement locale="id" expireSession={vi.fn()} initialPage={1} editorHref={() => '/roles/create'} />);
  expect(markup).toContain('Memuat definisi peran');
  expect(markup).not.toContain('Tambah peran khusus');
});

test('system definitions visibly read only; only custom definitions can be edited', () => {
  const props = { roles: [system, custom], locale: 'id' as const, scope: 'Peran aplikasi', query: '', setQuery: vi.fn(),
    select: vi.fn(), editHref: () => '/roles/2/edit', empty: 'Tidak ada peran', page: 1, lastPage: 1, navigate: vi.fn() };
  const markup = renderToStaticMarkup(<RoleCatalogue {...props} role={system} />);
  expect(markup).toContain('Peran sistem · hanya baca');
  expect(markup).toContain('aria-pressed="true" aria-label="Admin"');
  expect(markup).not.toContain('aria-label="Edit peran: Admin"');
  const detail = renderToStaticMarkup(<RoleCatalogue {...props} role={custom} />);
  expect(detail).toContain('aria-label="Edit peran: Staff reviewer"');
  expect(markup).not.toContain('Hapus');
});

test('editor asks for current password, and only shows TOTP field when required', () => {
  const actions = { close: vi.fn(), expireSession: vi.fn(), onSaved: vi.fn() };
  const regular = renderToStaticMarkup(<RoleEditor accountId={fixtureId(7)} {...actions} role={custom} locale="en" catalog={{ roles: [custom], permissions: [], requires_totp: false }} />);
  expect(regular).toContain('Confirm your current password');
  expect(regular).not.toContain('name="totp_code"');
  const stepped = renderToStaticMarkup(<RoleEditor accountId={fixtureId(7)} {...actions} locale="id" catalog={{ roles: [], permissions: ['users.view'], requires_totp: true }} />);
  expect(stepped).toContain('Kode autentikator');
  expect(stepped).toContain('name="totp_code"');
});

test('create and edit share a full-width wrapping name and independently collapsible permission groups', () => {
  const actions = { close: vi.fn(), expireSession: vi.fn(), onSaved: vi.fn() };
  const longName = 'regional-operations.quality-reviewer-and-access-coordinator';
  const catalog = { roles: [custom], permissions: ['account.manage-own', 'users.read', 'users.export'], requires_totp: false };
  for (const role of [undefined, { ...custom, name: longName, permissions: ['users.read'] }]) {
    const markup = renderToStaticMarkup(<RoleEditor accountId={fixtureId(7)} {...actions} role={role} locale="en" catalog={catalog} />);
    expect(markup).toMatch(/<textarea[^>]+class="ui-input roles-name-input"[^>]+name="name"[^>]+maxLength="64"/i);
    expect(markup).toContain('aria-describedby=');
    expect(markup).toMatch(/aria-expanded="true" aria-controls="[^"]+-workspace"/);
    expect(markup).toMatch(/aria-expanded="false" aria-controls="[^"]+-users"/);
    expect(markup).toContain(role ? '1 of 2 selected' : '0 of 2 selected');
    if (role) expect(markup).toContain(longName);
  }
});

test('role permission labels preserve catalog IDs and expose unknown permissions verbatim', async () => {
  const { groupRolePermissions } = await import('@/features/users/components/role-permissions');
  expect(groupRolePermissions('id', ['users.export', 'custom.review-orders', 'users.read', 'account.manage-own']))
    .toEqual([
      { group: 'workspace', label: 'Portal & akun', options: [{ id: 'account.manage-own', label: 'Kelola akun sendiri' }] },
      { group: 'users', label: 'Pengelolaan pengguna', options: [{ id: 'users.export', label: 'Ekspor pengguna' }, { id: 'users.read', label: 'Lihat pengguna' }] },
      { group: 'other', label: 'Izin lainnya', options: [{ id: 'custom.review-orders', label: 'custom.review-orders' }] },
    ]);
});
