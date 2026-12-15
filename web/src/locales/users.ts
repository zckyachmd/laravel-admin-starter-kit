import type { Locale } from './index';

type UserImportCounts = { created: number; skipped: number; rejected: number };

export const usersDirectoryCopy = {
  en: {
    title: 'User Directory', search: 'Search by name or email', status: 'Status', all: 'All statuses',
    export: 'Export CSV', exporting: 'Preparing CSV…', exportFailed: 'CSV could not be downloaded.',
    exportLimit: 'Too many users. Narrow the filters before exporting.',
    apply: 'Apply filters', name: 'Name', email: 'Email', role: 'Role', admin: 'Admin', member: 'Member',
    active: 'Active', disabled: 'Disabled', loading: 'Loading users…', empty: 'No users found.',
    failed: 'We couldn’t load the user directory.', retry: 'Try again', pages: 'User directory pages',
    activate: 'Activate', deactivate: 'Deactivate', cancel: 'Cancel', confirm: 'Confirm',
    confirmActivate: (name: string) => `Activate ${name}?`,
    confirmDeactivate: (name: string) => `Deactivate ${name}? This will end all their active sessions.`,
    saving: 'Updating account status…', saved: 'Account status updated.', reload: 'Reload users',
    protected: 'Administrator accounts are protected. Reload the directory to see the current account details.',
    unavailable: 'Changing account status requires database sessions on the application connection.',
    updateFailed: 'We couldn’t confirm the status change. Try again or reload the directory.',
    previous: 'Previous', next: 'Next', page: (current: string, last: string) => `Page ${current} of ${last}`,
  },
  id: {
    title: 'Daftar Pengguna', search: 'Cari berdasarkan nama atau email', status: 'Status', all: 'Semua status',
    export: 'Ekspor CSV', exporting: 'Menyiapkan CSV…', exportFailed: 'CSV tidak dapat diunduh.',
    exportLimit: 'Terlalu banyak pengguna. Persempit filter sebelum mengekspor.',
    apply: 'Terapkan filter', name: 'Nama', email: 'Email', role: 'Peran', admin: 'Admin', member: 'Anggota',
    active: 'Aktif', disabled: 'Nonaktif', loading: 'Memuat pengguna…', empty: 'Tidak ada pengguna yang ditemukan.',
    failed: 'Daftar pengguna tidak dapat dimuat.', retry: 'Coba lagi', pages: 'Halaman daftar pengguna',
    activate: 'Aktifkan', deactivate: 'Nonaktifkan', cancel: 'Batal', confirm: 'Konfirmasi',
    confirmActivate: (name: string) => `Aktifkan ${name}?`,
    confirmDeactivate: (name: string) => `Nonaktifkan ${name}? Semua sesi aktif pengguna ini akan berakhir.`,
    saving: 'Memperbarui status akun…', saved: 'Status akun diperbarui.', reload: 'Muat ulang pengguna',
    protected: 'Akun administrator dilindungi. Muat ulang daftar untuk melihat detail akun terkini.',
    unavailable: 'Perubahan status akun memerlukan penyimpanan sesi di database pada koneksi aplikasi.',
    updateFailed: 'Perubahan status belum dapat dipastikan. Coba lagi atau muat ulang daftar.',
    previous: 'Sebelumnya', next: 'Berikutnya', page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
  },
};

export const accessCatalogCopy = {
  en: {
    title: 'Role access', description: 'Admin is the only built-in Portal role. Custom roles do not grant Portal access.',
    role: 'Role', admin: 'Admin', signIn: 'Sign in', adminAccess: 'Use the admin portal',
    yes: 'Allowed', no: 'Not allowed', loading: 'Checking access…', failed: 'Could not load role access.', retry: 'Try again',
  },
  id: {
    title: 'Akses peran', description: 'Admin adalah satu-satunya peran bawaan Portal. Peran khusus tidak membuka akses Portal.',
    role: 'Peran', admin: 'Admin', signIn: 'Masuk', adminAccess: 'Menggunakan portal admin',
    yes: 'Diizinkan', no: 'Tidak diizinkan', loading: 'Memeriksa akses…', failed: 'Akses peran tidak dapat dimuat.', retry: 'Coba lagi',
  },
};

export const portalActivityCopy = {
  en: {
    title: 'Recent admin activity', description: 'Latest 50 supported events. Account details and changed values are not shown.',
    actor: 'Actor', event: 'Activity', time: 'Time', account: 'Account',
    display_name_changed: 'Updated display name', user_activated: 'Activated a user', user_deactivated: 'Deactivated a user', user_directory_exported: 'Exported user directory',
    loading: 'Loading activity…', empty: 'No activity to show.', failed: 'Could not load activity.', retry: 'Try again',
    limited: 'Older events are not shown in this overview.',
  },
  id: {
    title: 'Aktivitas admin terbaru', description: 'Maksimal 50 aktivitas terakhir yang didukung. Rincian akun dan nilai yang berubah tidak ditampilkan.',
    actor: 'Pelaku', event: 'Aktivitas', time: 'Waktu', account: 'Akun',
    display_name_changed: 'Memperbarui nama tampilan', user_activated: 'Mengaktifkan pengguna', user_deactivated: 'Menonaktifkan pengguna', user_directory_exported: 'Mengekspor daftar pengguna',
    loading: 'Memuat aktivitas…', empty: 'Belum ada aktivitas.', failed: 'Aktivitas tidak dapat dimuat.', retry: 'Coba lagi',
    limited: 'Aktivitas yang lebih lama tidak ditampilkan di ringkasan ini.',
  },
};

export const roleAssignmentCopy = {
  en: {
    title: 'Custom role', note: 'A custom role does not give this member access to the admin portal. A member can have one custom role.',
    loading: 'Loading roles…', empty: 'No custom roles are available.', assigned: 'Assigned', unavailableRole: 'Cannot be assigned',
    assign: 'Assign', remove: 'Remove', close: 'Close', cancel: 'Cancel', retry: 'Reload roles', saved: 'Assignment updated.',
    assignPrompt: (role: string) => `Assign ${role} to this member?`, removePrompt: (role: string) => `Remove ${role} from this member?`,
    password: 'Confirm your current password', totp: 'Authenticator code', saving: 'Saving…',
    forbidden: 'You do not have permission to manage this member’s custom role.',
    unavailable: 'Custom roles are not available for this member.',
    stale: 'Your form security check expired. Enter your password and try again.',
    conflict: 'The member’s roles changed. Reload the list before trying again.',
    invalidPassword: 'Enter your current password again.',
    invalidTotp: 'Enter a fresh six-digit authenticator code and your password.',
    failed: 'Could not confirm the member’s roles. Reload the list before trying again.',
  },
  id: {
    title: 'Peran khusus', note: 'Peran khusus tidak memberi anggota akses ke portal admin. Setiap anggota hanya bisa memiliki satu peran khusus.',
    loading: 'Memuat peran…', empty: 'Tidak ada peran khusus yang tersedia.', assigned: 'Ditetapkan', unavailableRole: 'Tidak dapat ditetapkan',
    assign: 'Tetapkan', remove: 'Lepas', close: 'Tutup', cancel: 'Batal', retry: 'Muat ulang peran', saved: 'Penetapan diperbarui.',
    assignPrompt: (role: string) => `Tetapkan ${role} ke anggota ini?`, removePrompt: (role: string) => `Lepas ${role} dari anggota ini?`,
    password: 'Konfirmasi kata sandi saat ini', totp: 'Kode autentikator', saving: 'Menyimpan…',
    forbidden: 'Anda tidak memiliki izin mengelola peran khusus anggota ini.',
    unavailable: 'Peran khusus tidak tersedia untuk anggota ini.',
    stale: 'Pemeriksaan keamanan formulir kedaluwarsa. Masukkan kata sandi dan coba lagi.',
    conflict: 'Peran anggota telah berubah. Muat ulang daftar sebelum mencoba lagi.',
    invalidPassword: 'Masukkan kembali kata sandi saat ini.',
    invalidTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.',
    failed: 'Peran anggota belum dapat dipastikan. Muat ulang daftar sebelum mencoba lagi.',
  },
} satisfies Record<Locale, Record<string, string | ((role: string) => string)>>;

export const roleAssignmentLabel = { en: roleAssignmentCopy.en.title, id: roleAssignmentCopy.id.title };

export const roleManagementCopy = {
  en: {
    title: 'Role definitions', description: 'Define permission sets here. This does not assign roles to users.',
    add: 'Add custom role', edit: 'Edit', editRole: 'Edit custom role', system: 'System role · read only',
    custom: 'Custom role', noPermissions: 'No permissions', empty: 'No role definitions.', loading: 'Loading role definitions…',
    failed: 'Role definitions could not be loaded.', retry: 'Try again', success: 'Role saved.', cancel: 'Cancel',
    name: 'Role name', nameHint: 'Use lowercase letters, digits, hyphens or periods, e.g. content-reviewer.', permissions: 'Permissions', password: 'Confirm your current password',
    totp: 'Authenticator code', save: 'Save role', saving: 'Saving…', denied: 'You no longer have permission to save roles.',
    invalid: 'Review the role name and selected permissions.', invalidPassword: 'Enter your current password again.',
    invalidTotp: 'Enter a fresh six-digit authenticator code and your password.', unavailable: 'Could not save the role. Try again.',
    staleForm: 'Your session is still active. Re-enter your confirmation and save again.',
    immutable: 'A system role or a role in use cannot be changed.',
  },
  id: {
    title: 'Definisi peran', description: 'Atur kumpulan izin di sini. Pengaturan ini tidak menetapkan peran ke pengguna.',
    add: 'Tambah peran khusus', edit: 'Edit', editRole: 'Edit peran khusus', system: 'Peran sistem · hanya baca',
    custom: 'Peran khusus', noPermissions: 'Tidak ada izin', empty: 'Belum ada definisi peran.', loading: 'Memuat definisi peran…',
    failed: 'Definisi peran tidak dapat dimuat.', retry: 'Coba lagi', success: 'Peran tersimpan.', cancel: 'Batal',
    name: 'Nama peran', nameHint: 'Gunakan huruf kecil, angka, tanda hubung, atau titik. Contoh: peninjau-konten.', permissions: 'Izin', password: 'Konfirmasi kata sandi saat ini',
    totp: 'Kode autentikator', save: 'Simpan peran', saving: 'Menyimpan…', denied: 'Anda tidak lagi memiliki izin untuk menyimpan peran.',
    invalid: 'Periksa nama peran dan izin yang dipilih.', invalidPassword: 'Masukkan kembali kata sandi saat ini.',
    invalidTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.', unavailable: 'Peran tidak dapat disimpan. Coba lagi.',
    staleForm: 'Sesi masih aktif. Ulangi konfirmasi lalu simpan lagi.',
    immutable: 'Peran sistem atau peran yang sedang dipakai tidak dapat diubah.',
  },
};

export const statusHistoryCopy = {
  en: {
    loading: 'Loading status history…', empty: 'No status changes recorded.',
    failed: 'We couldn’t load status history.', missing: 'This user no longer exists.',
    retry: 'Try again', close: 'Close history', when: 'Date and time', actor: 'Changed by',
    unknownActor: 'Unavailable', before: 'Before', after: 'After', active: 'Active', inactive: 'Inactive',
    pages: 'Status history pages', previous: 'Previous', next: 'Next',
    page: (current: string, last: string) => `Page ${current} of ${last}`,
  },
  id: {
    loading: 'Memuat riwayat status…', empty: 'Belum ada perubahan status yang tercatat.',
    failed: 'Riwayat status tidak dapat dimuat.', missing: 'Pengguna ini sudah tidak ada.',
    retry: 'Coba lagi', close: 'Tutup riwayat', when: 'Tanggal dan waktu', actor: 'Diubah oleh',
    unknownActor: 'Tidak tersedia', before: 'Sebelum', after: 'Sesudah', active: 'Aktif', inactive: 'Nonaktif',
    pages: 'Halaman riwayat status', previous: 'Sebelumnya', next: 'Berikutnya',
    page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
  },
};

export const statusHistoryLabel = { en: 'Status history', id: 'Riwayat status' };

export const userImportHistoryCopy = {
  en: { title: 'Import history', pending: 'Loading import history…', none: 'No import batches yet.', failed: 'Could not load import history.',
    retry: 'Reload history', batch: 'Batch', date: 'Time', created: 'Created', skipped: 'Skipped', rejected: 'Rejected' },
  id: { title: 'Riwayat impor', pending: 'Memuat riwayat impor…', none: 'Belum ada riwayat impor.', failed: 'Riwayat impor tidak dapat dimuat.',
    retry: 'Muat ulang riwayat', batch: 'Batch', date: 'Waktu', created: 'Dibuat', skipped: 'Dilewati', rejected: 'Ditolak' },
};

export const userImportPreviewCopy = {
  en: {
    title: 'Preview user CSV', close: 'Close preview', file: 'CSV file', submit: 'Validate file',
    help: 'Use a UTF-8 CSV (up to 256 KiB) with name,email as the first line. This preview does not change any account.',
    checking: 'Checking the file…', empty: 'There are no data rows.', line: 'Line', name: 'Name', email: 'Email',
    finding: 'Validation', ready: 'Valid format', required: 'Choose a CSV file.',
    tooBig: 'The CSV file must be at most 256 KiB.', failed: 'The CSV could not be previewed. Try again.',
    csrf: 'The session could not validate this request. Reload the page and try again.',
    summary: (valid: number, invalid: number) => `${valid} valid · ${invalid} need correction`,
    invalid_row: 'Expected a name and email in two columns.',
    invalid_name: 'Enter a name no longer than 255 characters.',
    invalid_email: 'Enter a valid email address.',
    duplicate_email: 'This email appears on multiple lines.',
    registered_email: 'Email is already registered.',
    confirm: 'I confirm that this file may create inactive Members. Registered emails will be skipped. No messages will be sent.',
    apply: 'Create new Members', applying: 'Creating new Members…',
    candidateLimit: 'Split the CSV into files with at most 25 valid candidates each.',
    applyFailed: 'The import result could not be confirmed. You can retry this file. Registered emails will be skipped.',
    throttled: 'Too many import attempts. Wait a minute and try again.',
    results: 'Import results', created: 'Created', skipped: 'Skipped', rejected: 'Rejected',
    outcome: (counts: UserImportCounts, batch: number) =>
      `Batch #${batch} · ${counts.created} created · ${counts.skipped} skipped · ${counts.rejected} rejected`,
  },
  id: {
    title: 'Pratinjau CSV pengguna', close: 'Tutup pratinjau', file: 'Berkas CSV', submit: 'Validasi berkas',
    help: 'Gunakan CSV UTF-8 (maksimal 256 KiB) dengan baris pertama name,email. Pratinjau ini tidak mengubah akun.',
    checking: 'Memeriksa berkas…', empty: 'Tidak ada baris data.', line: 'Baris', name: 'Nama', email: 'Email',
    finding: 'Validasi', ready: 'Format valid', required: 'Pilih berkas CSV.',
    tooBig: 'Ukuran berkas CSV maksimal 256 KiB.', failed: 'CSV tidak dapat dipratinjau. Coba lagi.',
    csrf: 'Permintaan tidak bisa divalidasi. Muat ulang halaman lalu coba lagi.',
    summary: (valid: number, invalid: number) => `${valid} valid · ${invalid} perlu diperbaiki`,
    invalid_row: 'Isi dua kolom: nama dan email.',
    invalid_name: 'Isi nama dengan maksimal 255 karakter.',
    invalid_email: 'Isi alamat email yang valid.',
    duplicate_email: 'Email ini muncul di beberapa baris.',
    registered_email: 'Email sudah terdaftar.',
    confirm: 'Saya mengonfirmasi bahwa berkas ini boleh membuat Anggota nonaktif. Email yang sudah terdaftar akan dilewati. Tidak ada pesan yang dikirim.',
    apply: 'Buat Anggota baru', applying: 'Membuat Anggota baru…',
    candidateLimit: 'Bagi CSV menjadi beberapa berkas dengan maksimal 25 kandidat valid per berkas.',
    applyFailed: 'Hasil impor belum dapat dipastikan. Anda dapat mencoba lagi. Email yang sudah terdaftar akan dilewati.',
    throttled: 'Terlalu banyak percobaan impor. Tunggu satu menit lalu coba lagi.',
    results: 'Hasil impor', created: 'Dibuat', skipped: 'Dilewati', rejected: 'Ditolak',
    outcome: (counts: UserImportCounts, batch: number) =>
      `Batch #${batch} · ${counts.created} dibuat · ${counts.skipped} dilewati · ${counts.rejected} ditolak`,
  },
};

export const usersTitle = { en: usersDirectoryCopy.en.title, id: usersDirectoryCopy.id.title };
