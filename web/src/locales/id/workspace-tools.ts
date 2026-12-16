import { settingsTitle } from './settings';

export const workspaceToolsCopy = {
  command: 'Cari perintah', commandHint: 'Cari halaman atau bagian menu Portal.', query: 'Cari nama halaman',
  placeholder: 'Cari halaman…', clear: 'Hapus pencarian', close: 'Tutup', pages: 'Halaman', suggestions: 'Coba buka',
  noMatches: (query: string) => `Tidak ada hasil untuk “${query}”`, noPages: 'Tidak ada halaman yang bisa dibuka.',
  emptyHint: 'Coba kata lain, atau pilih halaman di bawah.', move: 'Pilih', open: 'Buka',
  account: 'Akun', accountDescription: 'Kelola profil, keamanan, dan tampilan Portal.', usersGroup: 'Pengguna', profile: 'Profil', security: 'Keamanan', appearance: 'Tampilan', roles: 'Akses peran',
  notifications: 'Notifikasi', notificationsUnavailable: 'Notifikasi belum aktif',
  notificationsHint: 'Kotak masuk belum terhubung di instalasi ini.',
  help: 'Bantuan', serviceStatus: 'Status layanan',
  shortcutsHeading: 'Pintasan keyboard global', kioskShortcut: 'Masuk atau keluar mode kiosk',
  helpDescription: 'Panduan penggunaan Portal dan cara mendapatkan bantuan.',
  topicsLabel: 'Panduan penggunaan', contact: 'Hubungi admin', contactDescription: 'Untuk kendala akses, hubungi administrator Portal di organisasi Anda. Jangan sertakan kata sandi atau kode verifikasi.',
  guide: [
    { title: 'Mulai menggunakan Portal', body: 'Dasbor menampilkan pintasan dan informasi akun. Buka Cari Perintah di topbar untuk menemukan halaman.' },
    { title: 'Akun dan keamanan', body: 'Buka menu Akun untuk memperbarui profil, mengatur metode masuk, dan meninjau perangkat yang masih terhubung.' },
    { title: 'Pengguna', body: 'Buka Direktori Pengguna untuk meninjau akun dan opsi pengelolaan yang tersedia sesuai izin Anda.' },
    { title: settingsTitle, body: 'Tinjau pengaturan yang tersedia. Perubahan sensitif meminta konfirmasi sebelum disimpan.' },
  ],
} as const;
