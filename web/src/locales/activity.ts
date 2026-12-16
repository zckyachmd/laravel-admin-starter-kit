import { settingsTitle } from './settings';

export const activityCopy = {
  en: {
    title: 'Activity', description: 'Review recent module visits and selected Portal actions.',
    filter: 'Filter activity', filters: { all: 'All', actions: 'Actions', visits: 'Visits' },
    empty: { all: 'No activity to show.', actions: 'No actions recorded yet.', visits: 'No module visits recorded yet.' },
    actor: 'Actor', event: 'Activity', time: 'Time', account: 'Account', module: 'Module', noModule: 'Not recorded',
    module_visited: 'Visited a module', modules: { dashboard: 'Dashboard', users: 'Users', account: 'Account', settings: settingsTitle.en, diagnostics: 'Diagnostics', help: 'Help' },
    display_name_changed: 'Updated display name', account_profile_updated: 'Updated account profile', user_activated: 'Activated a user', user_deactivated: 'Deactivated a user', user_directory_exported: 'Exported user directory',
    loading: 'Loading activity…', failed: 'Could not load activity.', forbidden: 'You do not have permission to view Portal activity.', retry: 'Try again',
    limited: 'Older events are not shown in this overview.',
  },
  id: {
    title: 'Aktivitas', description: 'Lihat kunjungan modul dan tindakan terbaru di Portal.',
    filter: 'Filter aktivitas', filters: { all: 'Semua', actions: 'Aksi', visits: 'Kunjungan' },
    empty: { all: 'Belum ada aktivitas.', actions: 'Belum ada aksi yang tercatat.', visits: 'Belum ada kunjungan modul yang tercatat.' },
    actor: 'Pelaku', event: 'Aktivitas', time: 'Waktu', account: 'Akun', module: 'Modul', noModule: 'Tidak tercatat',
    module_visited: 'Mengunjungi modul', modules: { dashboard: 'Dasbor', users: 'Pengguna', account: 'Akun', settings: settingsTitle.id, diagnostics: 'Diagnostik', help: 'Bantuan' },
    display_name_changed: 'Memperbarui nama tampilan', account_profile_updated: 'Memperbarui profil akun', user_activated: 'Mengaktifkan pengguna', user_deactivated: 'Menonaktifkan pengguna', user_directory_exported: 'Mengekspor daftar pengguna',
    loading: 'Memuat aktivitas…', failed: 'Aktivitas tidak dapat dimuat.', forbidden: 'Anda tidak memiliki izin untuk melihat aktivitas Portal.', retry: 'Coba lagi',
    limited: 'Aktivitas yang lebih lama tidak ditampilkan di ringkasan ini.',
  },
};
