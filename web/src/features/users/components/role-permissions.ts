import type { Locale } from '@/locales';

const groupLabels = {
  en: { workspace: 'Portal & account', users: 'User management', access: 'Access catalog', monitoring: 'Monitoring', other: 'Other permissions' },
  id: { workspace: 'Portal & akun', users: 'Pengelolaan pengguna', access: 'Katalog akses', monitoring: 'Pemantauan', other: 'Izin lainnya' },
} as const;

export const permissionColumns = ['read', 'write', 'other'] as const;
type PermissionColumn = typeof permissionColumns[number];

type Group = keyof (typeof groupLabels)['en'];
const order: Group[] = ['workspace', 'users', 'access', 'monitoring', 'other'];

// Presentation for the API catalog's known capabilities. This never grants or filters permissions.
const names: Readonly<Partial<Record<string, readonly [Group, string, string, PermissionColumn]>>> = {
  'portal.access': ['workspace', 'Open the portal', 'Buka portal', 'read'],
  'account.manage-own': ['workspace', 'Manage own account', 'Kelola akun sendiri', 'write'],
  'users.read': ['users', 'View users', 'Lihat pengguna', 'read'],
  'users.export': ['users', 'Export users', 'Ekspor pengguna', 'read'],
  'users.change-member-status': ['users', 'Change account status', 'Ubah status akun', 'write'],
  'users.end-sessions': ['users', 'End user sessions', 'Akhiri sesi pengguna', 'write'],
  'users.resend-verification': ['users', 'Resend verification email', 'Kirim ulang email verifikasi', 'write'],
  'users.recover-sign-in': ['users', 'Assist with sign-in recovery', 'Bantu pemulihan akses masuk', 'write'],
  'users.invite-member': ['users', 'Invite members', 'Undang anggota', 'write'],
  'access.read': ['access', 'View access catalog', 'Lihat katalog akses', 'read'],
  'activity.read': ['monitoring', 'View activity', 'Lihat aktivitas', 'read'],
  'audit.read': ['monitoring', 'View audit trail', 'Lihat jejak audit', 'read'],
  'diagnostics.read': ['monitoring', 'View diagnostics', 'Lihat diagnostik', 'read'],
};

export function groupRolePermissions(locale: Locale, permissions: readonly string[]) {
  const buckets: Partial<Record<Group, { id: string; label: string; column: PermissionColumn; preset: boolean }[]>> = {};
  for (const id of permissions) {
    const entry = Object.hasOwn(names, id) ? names[id] : undefined;
    const group = entry?.[0] ?? 'other';
    const column = entry?.[3] ?? 'other';
    (buckets[group] ??= []).push({ id, label: entry?.[locale === 'id' ? 2 : 1] ?? id, column,
      preset: column === 'read' && id.endsWith('.read') });
  }
  return order.flatMap((group) => {
    const options = buckets[group];
    return options ? [{ group, label: groupLabels[locale][group], options }] : [];
  });
}
