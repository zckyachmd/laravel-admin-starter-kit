import { settingsTitle } from './settings';

export const activityCopy = {
  title: 'Aktivitas', description: 'Lihat kunjungan modul dan tindakan terbaru di Portal.',
  filter: 'Filter aktivitas', filters: { all: 'Semua', actions: 'Aksi', visits: 'Kunjungan' },
  empty: { all: 'Belum ada aktivitas.', actions: 'Belum ada aksi yang tercatat.', visits: 'Belum ada kunjungan modul yang tercatat.' },
  actor: 'Pelaku', event: 'Aktivitas', time: 'Waktu', account: 'Akun', module: 'Modul', noModule: 'Tidak tercatat',
  module_visited: 'Mengunjungi modul', modules: { dashboard: 'Dasbor', users: 'Pengguna', account: 'Akun', settings: settingsTitle, diagnostics: 'Diagnostik', help: 'Bantuan' },
  display_name_changed: 'Memperbarui nama tampilan', account_profile_updated: 'Memperbarui profil akun', user_activated: 'Mengaktifkan pengguna', user_deactivated: 'Menonaktifkan pengguna', user_directory_exported: 'Mengekspor daftar pengguna',
  loading: 'Memuat aktivitas…', failed: 'Aktivitas tidak dapat dimuat.', forbidden: 'Anda tidak memiliki izin untuk melihat aktivitas Portal.', retry: 'Coba lagi',
  limited: 'Aktivitas yang lebih lama tidak ditampilkan di ringkasan ini.',
};
