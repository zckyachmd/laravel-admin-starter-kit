import { settingsTitle } from './settings';

export const portalToolsCopy = {
  id: {
    command: 'Cari perintah', commandHint: 'Cari halaman atau bagian menu Portal.', query: 'Cari nama halaman',
    placeholder: 'Cari halaman…', clear: 'Hapus pencarian', close: 'Tutup', pages: 'Halaman', suggestions: 'Coba buka',
    noMatches: (query: string) => `Tidak ada hasil untuk “${query}”`, noPages: 'Tidak ada halaman yang bisa dibuka.',
    emptyHint: 'Coba kata lain, atau pilih halaman di bawah.', move: 'Pilih', open: 'Buka',
    account: 'Akun', accountDescription: 'Kelola profil, keamanan, dan tampilan Portal.', usersGroup: 'Pengguna', profile: 'Profil', security: 'Keamanan', appearance: 'Tampilan', roles: 'Akses peran', history: 'Riwayat impor',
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
      { title: settingsTitle.id, body: 'Tinjau pengaturan yang tersedia. Perubahan sensitif meminta konfirmasi sebelum disimpan.' },
    ],
  },
  en: {
    command: 'Search commands', commandHint: 'Find a Portal page or menu section.', query: 'Search page names',
    placeholder: 'Search pages…', clear: 'Clear search', close: 'Close', pages: 'Pages', suggestions: 'Try opening',
    noMatches: (query: string) => `No results for “${query}”`, noPages: 'There are no pages to open.',
    emptyHint: 'Try another term, or open a page below.', move: 'Select', open: 'Open',
    account: 'Account', accountDescription: 'Manage your profile, security, and Portal appearance.', usersGroup: 'Users', profile: 'Profile', security: 'Security', appearance: 'Appearance', roles: 'Role access', history: 'Import history',
    notifications: 'Notifications', notificationsUnavailable: 'Notifications are not active',
    notificationsHint: 'The inbox is not connected in this installation.',
    help: 'Help', serviceStatus: 'Service status',
    shortcutsHeading: 'Global keyboard shortcuts', kioskShortcut: 'Enter or exit kiosk mode',
    helpDescription: 'Learn how to use the Portal and get help.',
    topicsLabel: 'User guides', contact: 'Contact an administrator', contactDescription: 'For access issues, contact your organization’s Portal administrator. Do not share passwords or verification codes.',
    guide: [
      { title: 'Get started with the Portal', body: 'The dashboard shows shortcuts and account information. Use Search commands in the top bar to find a page.' },
      { title: 'Account and security', body: 'Open the account menu to update your profile, manage sign-in methods, and review your active devices.' },
      { title: 'Users', body: 'Open the User Directory to review accounts and see the management options available to you.' },
      { title: settingsTitle.en, body: 'Review the available settings. Sensitive changes require confirmation before they are saved.' },
    ],
  },
} as const;
