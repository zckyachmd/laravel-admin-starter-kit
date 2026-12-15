import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { roleAssignmentAction, RoleAssignmentDialog } from '@/features/users/components/role-assignment';

const role = { id: 1, name: 'reviewer', permissions: ['users.read'] };

test('only one custom role can be assigned, but existing role can always be removed', () => {
  expect(roleAssignmentAction({ ...role, assigned: false, assignable: true }, false)).toBe('assign');
  expect(roleAssignmentAction({ ...role, assigned: false, assignable: true }, true)).toBeUndefined();
  expect(roleAssignmentAction({ ...role, assigned: false, assignable: false }, false)).toBeUndefined();
  expect(roleAssignmentAction({ ...role, assigned: true, assignable: false }, true)).toBe('remove');
});

test('dialog does not promise portal access or show actions before the authoritative read', () => {
  const markup = renderToStaticMarkup(<RoleAssignmentDialog user={{ id: 3, name: 'Member Fixture' }}
    locale="id" close={vi.fn()} expireSession={vi.fn()} />);
  expect(markup).toContain('Peran khusus: Member Fixture');
  expect(markup).toContain('tidak memberi anggota akses ke portal admin');
  expect(markup).toContain('Memuat peran');
  expect(markup).not.toContain('>Tetapkan<');
  expect(markup).not.toContain('>Lepas<');
});
