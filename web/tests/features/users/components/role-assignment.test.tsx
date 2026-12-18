import { fixtureId } from '../../../support/fixture-id';
import type { PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { roleAssignmentAction, RoleAssignmentDialog } from '@/features/users/components/role-assignment';

// Render the body in Node; Playwright verifies the real portal and focus behavior.
vi.mock('@/components/ui/dialog', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/components/ui/dialog')>(),
  DialogContent: ({ children }: PropsWithChildren) => <>{children}</>,
}));

const role = { id: 1, name: 'reviewer', permissions: ['users.read'] };

test('only one custom role can be assigned, but existing role can always be removed', () => {
  expect(roleAssignmentAction({ ...role, assigned: false, assignable: true }, false)).toBe('assign');
  expect(roleAssignmentAction({ ...role, assigned: false, assignable: true }, true)).toBeUndefined();
  expect(roleAssignmentAction({ ...role, assigned: false, assignable: false }, false)).toBeUndefined();
  expect(roleAssignmentAction({ ...role, assigned: true, assignable: false }, true)).toBe('remove');
});

test('dialog does not promise portal access or show actions before the authoritative read', () => {
  const markup = renderToStaticMarkup(<RoleAssignmentDialog accountId={fixtureId(7)} user={{ id: fixtureId(3), name: 'Member Fixture' }}
    locale="id" close={vi.fn()} expireSession={vi.fn()} />);
  expect(markup).toContain('Kelola akses: Member Fixture');
  expect(markup).toContain('tidak memberi anggota akses ke Portal');
  expect(markup).toContain('Memuat peran');
  expect(markup).not.toContain('>Tetapkan<');
  expect(markup).not.toContain('>Lepas<');
});

test('application system role is read-only and does not load assignable roles', () => {
  const markup = renderToStaticMarkup(<RoleAssignmentDialog accountId={fixtureId(7)} user={{ id: fixtureId(1), name: 'System Admin' }}
    locale="en" platformRole="super-admin" canEdit={false} close={vi.fn()} expireSession={vi.fn()} />);
  expect(markup).toContain('Application');
  expect(markup).toContain('Super Admin');
  expect(markup).toContain('deployment operator');
  expect(markup).not.toContain('Loading roles');
  expect(markup).not.toContain('>Assign<');
});

test('team access names the team and does not show application role controls', () => {
  const markup = renderToStaticMarkup(<RoleAssignmentDialog accountId={fixtureId(7)} user={{ id: fixtureId(3), name: 'Member Fixture' }}
    teamId={fixtureId(25)} teamName="Delivery" locale="en" close={vi.fn()} expireSession={vi.fn()} />);
  expect(markup).toContain('Team: Delivery');
  expect(markup).not.toContain('deployment operator');
});
