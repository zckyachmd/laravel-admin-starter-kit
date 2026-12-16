export const teamAdmissionCopy = {
  capabilitiesFailed: 'Opsi penerimaan anggota tim belum bisa dimuat.', retry: 'Coba lagi',
  invite: { title: 'Undang anggota', description: 'Undang pengguna yang sudah punya akun aktif. Mereka harus menerima undangan untuk bergabung; peran tidak ditetapkan.', done: 'Permintaan undangan diterima. Akun yang memenuhi syarat akan menerima email.' },
  add: { title: 'Tambahkan langsung', description: 'Tambahkan pengguna terdaftar ke tim ini tanpa menunggu persetujuan. Tetapkan peran secara terpisah.', done: 'Keanggotaan tim aktif. Belum ada peran yang ditetapkan.' },
  email: 'Email terdaftar', password: 'Kata sandi Anda', code: 'Kode autentikator', cancel: 'Batal', busy: 'Mengirim…',
  unavailable: 'Tindakan ini tidak lagi tersedia.', target: 'Akun ini tidak memenuhi syarat untuk bergabung ke tim.',
  invalid: 'Periksa email dan detail verifikasi Anda.', failed: 'Permintaan tidak dapat diselesaikan. Coba lagi.',
} as const;

export const teamSwitcherCopy = {
  title: 'Ganti tim', back: 'Kembali ke menu', workspace: 'Ruang kerja', teams: 'Tim', instanceHelp: 'Akses tingkat aplikasi', switching: 'Mengganti…', help: 'Hanya tim yang dapat kamu akses.',
  instance: 'Aplikasi', readOnly: 'Hanya baca', none: 'Belum ada tim aktif', active: 'Tim aktif', unavailable: 'Tim ini sudah tidak tersedia. Muat ulang halaman untuk memeriksa akses.',
  failed: 'Belum bisa berganti', unchanged: 'Ruang kerja sebelumnya masih aktif.', changed: 'Ruang kerja diganti', retry: 'Coba lagi',
} as const;

export const teamDirectoryCopy = { title: 'Anggota tim', readOnly: 'Akses hanya baca', search: 'Cari anggota', apply: 'Cari', waiting: 'Memuat anggota…', unavailable: 'Direktori tim tidak tersedia.',
  empty: 'Tidak ada anggota yang cocok.', previous: 'Sebelumnya', next: 'Selanjutnya', name: 'Nama', email: 'Email', export: 'Unduh direktori tim' } as const;
