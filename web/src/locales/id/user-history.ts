export const userHistoryCopy = {
  teams: 'Tim', teamMemberAdded: 'Anggota ditambahkan',
  directory: 'Daftar Pengguna', security: 'Keamanan',
  disabled: 'Akun dinonaktifkan', enabled: 'Akun diaktifkan kembali', statusChanged: 'Status akun berubah',
  sessionsEnded: 'Semua sesi diakhiri', verificationRequested: 'Verifikasi email diminta',
  when: 'Waktu', actor: 'Oleh', account: 'Akun terdampak', email: 'Email', reason: 'Alasan', outcome: 'Hasil',
  changes: 'Perubahan', accountStatus: 'Status akun', close: 'Tutup', closeDetails: 'Tutup detail peristiwa',
  before: 'Sebelum', after: 'Sesudah', unknownActor: 'Tidak tersedia', retry: 'Coba lagi', missing: 'Pengguna ini sudah tidak tersedia.',
  loading: 'Memuat riwayat…', empty: 'Belum ada peristiwa tercatat untuk akun ini.',
  failed: 'Riwayat tidak dapat dimuat.', expired: 'Muat ulang riwayat untuk melanjutkan.', restart: 'Muat ulang riwayat',
  load: 'Muat lainnya', end: 'Akhir riwayat',
  sessionCount: (count: number) => `${new Intl.NumberFormat('id').format(count)} sesi aktif diakhiri.`,
};
