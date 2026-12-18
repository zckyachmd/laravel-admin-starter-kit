import type { Locale } from '@/locales';

const groupLabels = {
  en: { workspace: 'Portal & account', users: 'User management', access: 'Access catalog', monitoring: 'Monitoring', other: 'Other permissions' },
  id: { workspace: 'Portal & akun', users: 'Pengelolaan pengguna', access: 'Katalog akses', monitoring: 'Pemantauan', other: 'Izin lainnya' },
} as const;

type Group = keyof (typeof groupLabels)['en'];
const order: Group[] = ['workspace', 'users', 'access', 'monitoring', 'other'];

// Presentation for the API catalog's known capabilities. This never grants or filters permissions.
const names: Readonly<Partial<Record<string, readonly [Group, string, string]>>> = {
  'portal.access': ['workspace', 'Open the portal', 'Buka portal'],
  'account.manage-own': ['workspace', 'Manage own account', 'Kelola akun sendiri'],
  'users.read': ['users', 'View users', 'Lihat pengguna'],
  'users.export': ['users', 'Export users', 'Ekspor pengguna'],
  'users.change-member-status': ['users', 'Change account status', 'Ubah status akun'],
  'users.end-sessions': ['users', 'End user sessions', 'Akhiri sesi pengguna'],
  'users.resend-verification': ['users', 'Resend verification email', 'Kirim ulang email verifikasi'],
  'users.recover-sign-in': ['users', 'Assist with sign-in recovery', 'Bantu pemulihan akses masuk'],
  'users.invite-member': ['users', 'Invite members', 'Undang anggota'],
  'access.read': ['access', 'View access catalog', 'Lihat katalog akses'],
  'activity.read': ['monitoring', 'View activity', 'Lihat aktivitas'],
  'audit.read': ['monitoring', 'View audit trail', 'Lihat jejak audit'],
  'diagnostics.read': ['monitoring', 'View diagnostics', 'Lihat diagnostik'],
};

export function groupRolePermissions(locale: Locale, permissions: readonly string[]) {
  const buckets: Partial<Record<Group, { id: string; label: string }[]>> = {};
  for (const id of permissions) {
    const entry = Object.hasOwn(names, id) ? names[id] : undefined;
    const group = entry?.[0] ?? 'other';
    (buckets[group] ??= []).push({ id, label: entry?.[locale === 'id' ? 2 : 1] ?? id });
  }
  return order.flatMap((group) => {
    const options = buckets[group];
    return options ? [{ group, label: groupLabels[locale][group], options }] : [];
  });
}
