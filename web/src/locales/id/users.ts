export const usersDirectoryCopy = {
  title: 'Pengguna', search: 'Cari berdasarkan nama atau email', status: 'Status', all: 'Semua status',
  export: 'Ekspor CSV', exporting: 'Menyiapkan CSV…', exportFailed: 'CSV tidak dapat diunduh.',
  exportLimit: 'Terlalu banyak pengguna. Persempit filter sebelum mengekspor.',
  apply: 'Terapkan filter', name: 'Nama', email: 'Email', role: 'Peran', admin: 'Admin', member: 'Anggota',
  active: 'Aktif', setupRequired: 'Perlu penyiapan akun', disabled: 'Nonaktif', loading: 'Memuat pengguna…', empty: 'Tidak ada pengguna yang ditemukan.',
  failed: 'Daftar pengguna tidak dapat dimuat.', retry: 'Coba lagi', pages: 'Halaman daftar pengguna',
  activate: 'Aktifkan', deactivate: 'Nonaktifkan', cancel: 'Batal', confirm: 'Konfirmasi',
  confirmActivate: (name: string) => `Aktifkan ${name}?`,
  confirmDeactivate: (name: string) => `Nonaktifkan ${name}? Semua sesi aktif pengguna ini akan berakhir.`,
  saving: 'Memperbarui status akun…', saved: 'Status akun diperbarui.', reload: 'Muat ulang pengguna',
  protected: 'Akun administrator dilindungi. Muat ulang daftar untuk melihat detail akun terkini.',
  unavailable: 'Perubahan status akun memerlukan penyimpanan sesi di database pada koneksi aplikasi.',
  updateFailed: 'Perubahan status belum dapat dipastikan. Coba lagi atau muat ulang daftar.',
  previous: 'Sebelumnya', next: 'Berikutnya', page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
};

export const accessCatalogCopy = {
  title: 'Akses peran', description: 'Lihat apakah peran dasar Admin dapat masuk dan membuka ruang kerja. Definisi dan penetapan peran dikelola terpisah.',
  role: 'Peran', admin: 'Admin', signIn: 'Masuk', adminAccess: 'Akses Portal',
  yes: 'Diizinkan', no: 'Tidak diizinkan', loading: 'Memeriksa akses…', failed: 'Akses peran tidak dapat dimuat.', retry: 'Coba lagi',
};

export const roleAssignmentCopy = {
  title: 'Kelola akses', scope: 'Cakupan akses', application: 'Aplikasi', team: 'Tim',
  superAdmin: 'Super Admin', appAdmin: 'Admin Aplikasi', noPlatformRole: 'Tidak ada peran aplikasi.',
  protectedRole: 'Peran aplikasi diubah oleh operator deployment, bukan dari layar ini.', note: 'Peran khusus tidak memberi anggota akses ke Portal. Setiap anggota hanya bisa memiliki satu peran khusus.',
  refreshFailed: 'Perubahan tersimpan, tetapi daftar peran terbaru belum bisa dimuat. Coba lagi untuk memuat ulang daftar.',
  loading: 'Memuat peran…', empty: 'Tidak ada peran khusus yang tersedia.', assigned: 'Ditetapkan', unavailableRole: 'Tidak dapat ditetapkan',
  assign: 'Tetapkan', remove: 'Lepas', close: 'Tutup', cancel: 'Batal', retry: 'Muat ulang peran', saved: 'Penetapan diperbarui.',
  assignPrompt: (role: string) => `Tetapkan ${role} ke anggota ini?`, removePrompt: (role: string) => `Lepas ${role} dari anggota ini?`,
  password: 'Konfirmasi kata sandi saat ini', totp: 'Kode autentikator', saving: 'Menyimpan…',
  forbidden: 'Anda tidak memiliki izin mengelola peran khusus anggota ini.',
  unavailable: 'Peran khusus tidak tersedia untuk anggota ini.',
  stale: 'Pemeriksaan keamanan formulir kedaluwarsa. Masukkan kata sandi dan coba lagi.',
  conflict: 'Akun atau penetapan peran berubah. Muat ulang daftar sebelum mencoba lagi.',
  invalidPassword: 'Masukkan kembali kata sandi saat ini.',
  invalidTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.',
  failed: 'Peran anggota belum dapat dipastikan. Muat ulang daftar sebelum mencoba lagi.',
};

export const roleAssignmentLabel = roleAssignmentCopy.title;

export const roleManagementCopy = {
  title: 'Definisi peran', description: 'Atur kumpulan izin di sini. Pengaturan ini tidak menetapkan peran ke pengguna.',
  add: 'Tambah peran khusus', edit: 'Edit', editRole: 'Edit peran khusus', system: 'Peran sistem · hanya baca',
  custom: 'Peran khusus', noPermissions: 'Tidak ada izin', empty: 'Belum ada definisi peran.', loading: 'Memuat definisi peran…',
  failed: 'Definisi peran tidak dapat dimuat.', retry: 'Coba lagi', success: 'Peran tersimpan.', cancel: 'Batal',
  name: 'Nama peran', nameHint: 'Gunakan huruf kecil, angka, tanda hubung, atau titik. Contoh: peninjau-konten.', permissions: 'Izin', password: 'Konfirmasi kata sandi saat ini',
  totp: 'Kode autentikator', save: 'Simpan peran', saving: 'Menyimpan…', denied: 'Anda tidak lagi memiliki izin untuk menyimpan peran.',
  invalid: 'Periksa nama peran dan izin yang dipilih.', invalidPassword: 'Masukkan kembali kata sandi saat ini.',
  invalidTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.', unavailable: 'Peran tidak dapat disimpan. Coba lagi.',
  staleForm: 'Sesi masih aktif. Ulangi konfirmasi lalu simpan lagi.',
  staleRole: 'Peran ini berubah setelah Anda membukanya. Muat ulang daftar peran sebelum mengedit lagi.', reloadRoles: 'Muat ulang daftar peran',
  immutable: 'Akun Anda berubah atau peran ini tidak bisa diedit. Tutup editor dan tinjau daftar peran terbaru.',
};

export const statusHistoryCopy = {
  loading: 'Memuat riwayat status…', empty: 'Belum ada perubahan status yang tercatat.',
  failed: 'Riwayat status tidak dapat dimuat.', missing: 'Pengguna ini sudah tidak ada.',
  retry: 'Coba lagi', close: 'Tutup riwayat', when: 'Tanggal dan waktu', actor: 'Diubah oleh',
  unknownActor: 'Tidak tersedia', before: 'Sebelum', after: 'Sesudah', active: 'Aktif', inactive: 'Nonaktif',
  pages: 'Halaman riwayat status', previous: 'Sebelumnya', next: 'Berikutnya',
  page: (current: string, last: string) => `Halaman ${current} dari ${last}`,
};

export const statusHistoryLabel = 'Riwayat status';

export const usersTitle = usersDirectoryCopy.title;

export const directoryUi = {
  manageRoles: 'Kelola peran', requestVerification: 'Kirim email verifikasi',
  audiences: 'Semua akun', total: 'Total akun', teams: 'Tim', allTeams: 'Semua tim', security: 'Keamanan', action: 'Aksi',
  filters: 'Filter', filterTitle: 'Filter dan urutkan', sort: 'Urutkan berdasarkan nama', ascending: 'Nama · A–Z', descending: 'Nama · Z–A',
  clear: 'Reset', export: 'Ekspor', exportTitle: 'Ekspor pengguna', csv: 'Unduh CSV', xlsx: 'Unduh XLSX',
  exportFailed: 'Ekspor tidak dapat diunduh.', downloading: 'Menyiapkan unduhan…', exportScope: 'Mencakup semua hasil terfilter yang diizinkan, bukan hanya halaman ini.',
  details: 'Lihat detail', show: 'Buka detail', hide: 'Ciutkan detail', close: 'Tutup', reasonCategory: 'Kategori alasan', chooseReason: 'Pilih kategori',
  reasonDetail: 'Alasan', reasonHint: 'Tersimpan di Audit. Jangan masukkan kata sandi atau kode.', reasonMissing: 'Isi alasan sebelum melanjutkan.',
  categoryMissing: 'Pilih kategori alasan yang valid.', refreshAfterConflict: 'Muat ulang direktori',
  changeConflict: 'Akun ini berubah. Periksa status terbaru sebelum mencoba lagi.',
  changeForbidden: 'Anda tidak lagi memiliki izin mengubah akun ini.', changeExpired: 'Formulir kedaluwarsa. Tutup lalu buka kembali.',
  changeUncertain: 'Perubahan belum dapat dipastikan. Periksa status terkini sebelum mencoba lagi.',
  activateDetails: 'Pengguna bisa masuk kembali. Sesi sebelumnya tidak dipulihkan.',
  deactivateDetails: 'Sesi aktif berakhir. Pengguna tidak bisa masuk sampai akunnya diaktifkan kembali.',
  emailVerified: 'Email terverifikasi', emailNotVerified: 'Email belum terverifikasi', passkeySet: 'Passkey sudah disiapkan', passkeyUnset: 'Belum ada passkey',
  totpSet: 'Autentikasi dua faktor aktif', totpUnset: 'Autentikasi dua faktor belum aktif', securityUnknown: 'Detail keamanan tidak tersedia',
  noRole: 'Tidak ada peran aplikasi', noTeam: 'Belum ada tim', rowLabel: (name: string) => 'Aksi untuk ' + name,
  results: (value: string) => value + ' hasil', range: (first: string, last: string, total: string) => `${first}–${last} dari ${total}`,
  reasons: { policy: 'Kebijakan atau perubahan akses', security: 'Keamanan akun', account_recovery: 'Pemulihan akun', account_verification: 'Verifikasi akun', administrative: 'Administratif', other: 'Lainnya' },
} as const;

export const directoryPagingCopy = { mode: 'Mode tabel', scroll: 'Muat saat gulir', pages: 'Paginasi', more: 'Muat lagi', loading: 'Memuat pengguna berikutnya…', retry: 'Coba lagi', end: 'Semua hasil telah dimuat', first: 'Halaman pertama', last: 'Halaman terakhir', size: 'Baris per halaman', suffix: '/hal', jump: 'Lompat ke halaman', of: 'dari', clearQuery: 'Hapus pencarian' };
