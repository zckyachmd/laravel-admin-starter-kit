import { settingsTitle } from './settings';

export const dashboardCopy = {
  title: 'Dasbor', description: 'Ringkasan ruang kerja dan akun Anda.',
  shortcuts: 'Pintasan', shortcutsHint: 'Halaman yang tersedia untuk akun Anda.',
  account: 'Akun saya', accountHint: 'Profil dan akses masuk Anda.',
  users: 'Daftar pengguna', usersHint: 'Akun, status, dan akses pengguna',
  settings: settingsTitle, settingsHint: 'Akses dan preferensi aplikasi',
  profile: 'Profil', profileHint: 'Informasi pribadi',
  security: 'Keamanan', securityHint: 'Metode masuk dan perangkat',
} as const;

export const dailyNotes = [
  'Ruang untuk berpikir jernih dan bekerja bersama.',
  'Pekerjaan yang rapi membantu orang berikutnya.',
  'Pertanyaan yang tepat membuat langkah berikutnya lebih jelas.',
  'Hal yang rumit lebih mudah dipahami saat dijelaskan bersama.',
  'Ide yang baik layak diberi ruang untuk diuji.',
  'Kejelasan hari ini memudahkan keputusan esok.',
  'Kerja yang baik memberi ruang untuk saling memahami.',
] as const;

export const dashboardGreeting = { morning: 'Selamat pagi', midday: 'Selamat siang', afternoon: 'Selamat sore', night: 'Selamat malam' } as const;
