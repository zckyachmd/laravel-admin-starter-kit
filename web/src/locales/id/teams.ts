export const teamAdmissionCopy = {
  candidateSearch: 'Cari akun terdaftar', candidateMinimum: 'Ketik minimal 3 karakter.', candidateLoading: 'Mencari akun yang memenuhi syarat…', candidateEmpty: 'Tidak ada akun yang cocok.', candidateFailed: 'Pencarian akun tidak dapat dilakukan.', changeCandidate: 'Ganti akun',
  capabilitiesFailed: 'Opsi penerimaan anggota tim belum bisa dimuat.', retry: 'Coba lagi',
  invite: { title: 'Undang anggota', description: 'Undang pengguna yang sudah punya akun aktif. Mereka harus menerima undangan untuk bergabung; peran tidak ditetapkan.', done: 'Permintaan undangan diterima. Akun yang memenuhi syarat akan menerima email.' },
  add: { title: 'Tambahkan langsung', description: 'Tambahkan pengguna terdaftar ke tim ini tanpa menunggu persetujuan. Tetapkan peran secara terpisah.', done: 'Keanggotaan tim aktif. Belum ada peran yang ditetapkan.' },
  email: 'Email terdaftar', password: 'Kata sandi Anda', code: 'Kode autentikator', cancel: 'Batal', busy: 'Mengirim…',
  unavailable: 'Tindakan ini tidak lagi tersedia.', target: 'Akun ini tidak memenuhi syarat untuk bergabung ke tim.',
  invalid: 'Periksa email dan detail verifikasi Anda.', failed: 'Permintaan tidak dapat diselesaikan. Coba lagi.',
} as const;

export const teamSwitcherCopy = {
  title: 'Ganti tim', back: 'Kembali ke menu', choose: 'Pilih tim', teams: 'Tim', instanceHelp: 'Akses tingkat aplikasi', switching: 'Mengganti…', help: 'Hanya tim yang dapat kamu akses.',
  instance: 'Aplikasi', readOnly: 'Hanya baca', none: 'Belum ada tim aktif', active: 'Tim aktif', unavailable: 'Tim ini sudah tidak tersedia. Muat ulang halaman untuk memeriksa akses.',
  failed: 'Belum bisa berganti', unchanged: 'Ruang kerja sebelumnya masih aktif.', changed: 'Ruang kerja diganti', retry: 'Coba lagi',
} as const;

export const teamDirectoryCopy = { backToTeams: 'Semua tim', sectionsLoading: 'Memuat bagian tim…', requestsDescription: 'Tinjau pengajuan untuk bergabung ke tim ini.', rosterDescription: 'Lihat anggota tim ini.',  teamAdmin: 'Admin tim', sections: 'Bagian tim', membersSection: 'Anggota', description: 'Kelola keanggotaan dan akses tim ini.', roles: 'Peran tim', noRole: 'Tanpa peran tim', joined: 'Bergabung', actions: 'Aksi anggota', retry: 'Coba lagi', end: 'Akhir daftar anggota', noMembers: 'Tim ini belum memiliki anggota.', title: 'Anggota tim', readOnly: 'Akses hanya baca', search: 'Cari anggota', apply: 'Cari', waiting: 'Memuat anggota…', unavailable: 'Direktori tim tidak tersedia.',
  empty: 'Tidak ada anggota yang cocok.', previous: 'Sebelumnya', next: 'Selanjutnya', name: 'Nama', email: 'Email', export: 'Unduh direktori tim' } as const;

export const teamIndexCopy = {
  summary: 'Ringkasan tim', summaryDescription: 'Ikhtisar tim dalam mode hanya baca.',
  copyLink: 'Salin tautan tim', linkCopied: 'Tautan tim disalin.', linkCopyFailed: 'Tautan tim tidak dapat disalin.', requests: 'Permintaan akses',
  metricInfo: (label: string) => `Tentang ${label}`, activeMetricHint: 'Tim aktif dapat dibuka sebagai ruang kerja oleh pengguna yang memiliki akses.', archivedMetricHint: 'Tim yang diarsipkan tetap tercantum di direktori, tetapi tidak dapat dibuka sebagai ruang kerja.',
  title: 'Tim', description: 'Cari tim, lihat pemiliknya, dan kelola akses.',
  create: 'Buat tim', createDescription: 'Isi nama tim dan deskripsi jika diperlukan. Anda akan menjadi pemilik dan admin tim.',
  name: 'Tim', nameField: 'Nama tim', descriptionField: 'Deskripsi (opsional)',
  total: 'Total tim', active: 'Aktif', archived: 'Diarsipkan', owner: 'Pemilik', members: 'Anggota', status: 'Status',
  allStatuses: 'Semua status', search: 'Cari tim atau pemilik', clearSearch: 'Hapus pencarian', clearFilters: 'Hapus filter',
  noOwner: 'Tanpa pemilik', actions: (team: string) => `Aksi untuk ${team}`, activity: 'Aktivitas', audit: 'Jejak audit',
  invitations: 'Undangan',
  sortMenu: 'Urutkan', sort: (label: string, descending: boolean) => `Urutkan menurut ${label}, ${descending ? 'menurun' : 'menaik'}`,
  empty: 'Belum ada tim.', noMatches: 'Tidak ada tim yang sesuai dengan pencarian atau filter.', unavailable: 'Coba lagi untuk memuat ulang direktori.',
  noMatchesTitle: 'Tim tidak ditemukan', emptyDescription: 'Tim akan muncul di sini setelah dibuat.', showAll: 'Tampilkan semua tim', unavailableTitle: 'Tim tidak dapat dimuat',
  denied: 'Anda tidak punya akses ke direktori tim ini.', retry: 'Coba lagi', loading: 'Memuat tim…',
  previous: 'Halaman sebelumnya', next: 'Halaman berikutnya', page: (page: string, last: string) => `Halaman ${page} dari ${last}`,
  close: 'Tutup', cancel: 'Batal', created: 'Tim dibuat.', createFailed: 'Tim tidak dapat dibuat.',
  invalid: 'Periksa nama dan deskripsi tim, lalu coba lagi.', openFailed: 'Ruang kerja tidak dapat dibuka.',
};

export const teamOwnershipCopy = {
  actions: 'Aksi tim', transfer: 'Alihkan kepemilikan', accept: 'Terima kepemilikan', search: 'Cari anggota tim',
  choose: 'Pilih anggota tim. Kepemilikan baru berpindah setelah penerima menyetujui.', review: 'Tinjau pengalihan',
  confirm: 'Konfirmasi pengalihan kepemilikan', confirmCopy: 'Periksa pemilik dan penerima. Tidak ada perubahan sampai penerima menyetujui.',
  acceptCopy: 'Terima tanggung jawab atas tim ini. Pemilik saat ini tetap memegang tanggung jawab sampai Anda mengonfirmasi.',
  owner: 'Pemilik saat ini', recipient: 'Penerima', pending: 'Menunggu persetujuan', expires: 'Kedaluwarsa',
  empty: 'Tidak ada anggota tim yang cocok.', loading: 'Mencari anggota tim…', failedSearch: 'Pencarian anggota tim gagal.',
  confirmName: (team: string) => `Ketik ${team} untuk mengonfirmasi`, back: 'Kembali', submit: 'Kirim permintaan',
  invalid: 'Periksa penerima dan informasi verifikasi.', unavailable: 'Permintaan ini tidak lagi tersedia.',
  failed: 'Permintaan pengalihan tidak dapat diselesaikan.', sent: 'Permintaan pengalihan dikirim.', accepted: 'Kepemilikan dialihkan.',
};

export const teamRosterCopy = {'search': 'Cari nama atau email', 'status': 'Status akun', 'role': 'Peran tim', 'active': 'Aktif', 'disabled': 'Nonaktif', 'setup': 'Perlu penyiapan', 'member': 'Anggota', 'columns': 'Kolom', 'export': 'Ekspor', 'csv': 'Ekspor CSV', 'xlsx': 'Ekspor XLSX', 'clearFilters': 'Hapus filter', 'sort': 'Urutkan'} as const;
