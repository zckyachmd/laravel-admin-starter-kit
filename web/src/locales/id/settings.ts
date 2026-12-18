export const settingsCopy = {
  title: 'Pengaturan Instans', description: 'Pilih fitur yang dapat digunakan admin. Konfigurasi deployment menentukan fitur yang bisa diaktifkan di sini.',
  membership: 'Cara menambah anggota',
  membershipHelp: 'Pilih cara menambah anggota untuk semua tim.',
  membershipDirect: 'Tambah langsung',
  membershipInvite: 'Undang anggota',
  membershipNone: 'Belum ada cara yang dipilih',
  membershipUnavailable: 'Tidak tersedia',
  proofHint: 'Konfirmasi dengan kata sandi saat ini untuk menerapkan perubahan di bawah.',
  unavailable: 'Tidak tersedia pada deployment ini.', on: 'Aktif', off: 'Nonaktif', loading: 'Memuat pengaturan instans…',
  save: 'Tinjau perubahan', proof: 'Konfirmasi perubahan pengaturan', password: 'Konfirmasi kata sandi saat ini', totp: 'Kode autentikator',
  submit: 'Simpan perubahan', saving: 'Menyimpan…', cancel: 'Batal', retry: 'Muat ulang pengaturan', done: 'Pengaturan tersimpan.',
  forbidden: 'Anda tidak memiliki izin mengelola pengaturan instans.',
  unavailablePage: 'Pengaturan Instans tidak tersedia pada deployment ini.',
  failed: 'Pengaturan Instans tidak dapat dimuat. Coba lagi.',
  writeFailed: 'Perubahan belum dapat dipastikan. Muat ulang untuk melihat pengaturan yang tersimpan.',
  conflict: 'Pengaturan ini tidak bisa disimpan bersamaan atau ketersediaannya berubah. Muat ulang dan tinjau perubahan.',
  stale: 'Pemeriksaan keamanan kedaluwarsa. Masukkan kembali kredensial sebelum mencoba lagi.',
  badPassword: 'Masukkan kembali kata sandi saat ini.',
  badTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.',
} as const;

export const settingsTitle = settingsCopy.title;
