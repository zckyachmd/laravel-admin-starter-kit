export const auditTrailCopy = {
  en: {
    title: 'Audit trail', description: 'Review recorded changes and administrative events.',
    filter: 'Filter loaded records', filters: { all: 'All events', changes: 'Changes', lifecycle: 'Lifecycle events' },
    loading: 'Loading audit records…', forbidden: 'You do not have access to this audit trail.',
    failed: 'Could not load the audit trail.', retry: 'Try again', empty: 'No matching audit records.',
    noneLoaded: 'No matching records in the loaded pages. More records may be available.',
    unknown: 'Audit event', actor: 'Actor ID', system: 'System', subject: 'Account ID', role: 'Role ID', request: 'Access request ID',
    change: 'Change', assigned: 'Role assigned', unassigned: 'Role removed', loadMore: 'Load more',
    cursorExpired: 'This list has expired. Reload to continue.', loadMoreFailed: 'Could not load more records.', restart: 'Reload list',
    yes: 'Yes', no: 'No', sessionsEnded: 'Sessions ended', signInMethod: 'Sign-in method', passkeys: 'Passkeys', totp: 'Authenticator (2FA)',
  },
  id: {
    title: 'Jejak audit', description: 'Tinjau perubahan dan peristiwa administratif yang tercatat.',
    filter: 'Filter catatan yang dimuat', filters: { all: 'Semua peristiwa', changes: 'Perubahan', lifecycle: 'Peristiwa siklus' },
    loading: 'Memuat catatan audit…', forbidden: 'Anda tidak punya akses ke jejak audit ini.',
    failed: 'Jejak audit belum bisa dimuat.', retry: 'Coba lagi', empty: 'Tidak ada catatan audit yang cocok.',
    noneLoaded: 'Belum ada catatan yang cocok di halaman yang dimuat. Masih ada halaman lain.',
    unknown: 'Peristiwa audit', actor: 'ID pelaku', system: 'Sistem', subject: 'ID akun', role: 'ID peran', request: 'ID pengajuan akses',
    change: 'Perubahan', assigned: 'Peran diberikan', unassigned: 'Peran dicabut', loadMore: 'Muat lagi',
    cursorExpired: 'Daftar ini sudah kedaluwarsa. Muat ulang untuk melanjutkan.', loadMoreFailed: 'Catatan berikutnya belum bisa dimuat.', restart: 'Muat ulang daftar',
    yes: 'Ya', no: 'Tidak', sessionsEnded: 'Sesi diakhiri', signInMethod: 'Metode masuk', passkeys: 'Passkey', totp: 'Autentikator (2FA)',
  },
} as const;

const labels: Record<string, readonly [string, string]> = {
  web_push_preference_changed: ['Push preference changed', 'Preferensi push diubah'],
  portal_setting_changed: ['Application setting changed', 'Pengaturan aplikasi diubah'],
  console_user_created: ['Account provisioned', 'Akun disiapkan'],
  console_user_two_factor_reset: ['Authenticator reset by operator', 'Autentikator direset operator'],
  account_two_factor_disabled: ['Authenticator disabled', 'Autentikator dinonaktifkan'],
  admin_role_granted: ['Administrator granted', 'Peran administrator diberikan'],
  portal_role_assignment_changed: ['Role assignment changed', 'Penetapan peran diubah'],
  portal_role_definition_created: ['Role created', 'Peran dibuat'],
  portal_role_definition_updated: ['Role updated', 'Peran diperbarui'],
  user_email_verification_requested: ['User email verification requested', 'Verifikasi email pengguna diminta'],
  user_sessions_ended: ['User sessions ended by administrator', 'Sesi pengguna diakhiri administrator'],
  user_sign_in_factor_disabled: ['Sign-in method disabled after recovery', 'Metode masuk dinonaktifkan setelah pemulihan'],
  user_status_changed: ['Account status changed', 'Status akun diubah'],
  'member_invitation.issued': ['Invitation issued', 'Undangan dibuat'],
  'member_invitation.failed': ['Invitation failed', 'Undangan gagal'],
  'member_invitation.accepted': ['Invitation accepted', 'Undangan diterima'],
  'portal_access_request.submitted': ['Access requested', 'Akses diajukan'],
  'portal_access_request.resolved': ['Access request reviewed', 'Pengajuan akses ditinjau'],
  team_role_created: ['Team role created', 'Peran tim dibuat'],
  team_role_updated: ['Team role updated', 'Peran tim diperbarui'],
  team_role_assignment_changed: ['Team role assignment changed', 'Penetapan peran tim diubah'],
  team_member_removed: ['Team member removed', 'Anggota tim dikeluarkan'],
  team_invitation_issued: ['Team invitation issued', 'Undangan tim dibuat'],
  team_directory_observed: ['Team directory viewed', 'Daftar anggota tim dilihat'],
  team_invitation_declined: ['Team invitation declined', 'Undangan tim ditolak'],
  team_invitation_accepted: ['Team invitation accepted', 'Undangan tim diterima'],
  team_member_added: ['Team member added', 'Anggota tim ditambahkan'],
};

export function auditEventLabel(event: string, locale: 'en' | 'id') {
  return Object.hasOwn(labels, event) ? labels[event]?.[locale === 'en' ? 0 : 1] : undefined;
}

const fields: Record<string, readonly [string, string]> = {
  web_push_enabled: ['Push notifications', 'Notifikasi push'],
  role_definitions: ['Role definitions', 'Definisi peran'],
  role_assignments: ['Role assignments', 'Penetapan peran'],
  team_direct_add: ['Direct team admission', 'Penambahan langsung ke tim'],
  team_invitations: ['Team invitations', 'Undangan tim'],
  is_admin: ['Administrator flag', 'Status administrator'],
  is_disabled: ['Account disabled', 'Akun dinonaktifkan'],
  permission_count: ['Permission count', 'Jumlah izin'],
  member: ['Team membership', 'Keanggotaan tim'],
};

export function auditFieldLabel(field: string, locale: 'en' | 'id') {
  return Object.hasOwn(fields, field) ? fields[field]?.[locale === 'en' ? 0 : 1] : undefined;
}
