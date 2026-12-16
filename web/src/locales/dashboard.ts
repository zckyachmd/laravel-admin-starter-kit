import { settingsTitle } from './settings';

export const dashboardCopy = {
  id: {
    title: 'Dasbor', description: 'Ringkasan ruang kerja dan akun Anda.',
    shortcuts: 'Pintasan', shortcutsHint: 'Halaman yang tersedia untuk akun Anda.',
    account: 'Akun saya', accountHint: 'Profil dan akses masuk Anda.',
    users: 'Daftar pengguna', usersHint: 'Akun, status, dan akses pengguna',
    settings: settingsTitle.id, settingsHint: 'Akses dan preferensi aplikasi',
    profile: 'Profil', profileHint: 'Informasi pribadi',
    security: 'Keamanan', securityHint: 'Metode masuk dan perangkat',
  },
  en: {
    title: 'Dashboard', description: 'An overview of your workspace and account.',
    shortcuts: 'Shortcuts', shortcutsHint: 'Pages available to your account.',
    account: 'My account', accountHint: 'Your profile and sign-in access.',
    users: 'User directory', usersHint: 'Accounts, status, and user access',
    settings: settingsTitle.en, settingsHint: 'Application access and preferences',
    profile: 'Profile', profileHint: 'Personal information',
    security: 'Security', securityHint: 'Sign-in methods and devices',
  },
} as const;

export const dailyNotes = [
  ['Ruang untuk berpikir jernih dan bekerja bersama.', 'Space to think clearly and work together.'],
  ['Pekerjaan yang rapi membantu orang berikutnya.', 'Careful work helps the next person.'],
  ['Pertanyaan yang tepat membuat langkah berikutnya lebih jelas.', 'A good question makes the next step clearer.'],
  ['Hal yang rumit lebih mudah dipahami saat dijelaskan bersama.', 'Complex ideas get clearer when we explain them together.'],
  ['Ide yang baik layak diberi ruang untuk diuji.', 'Good ideas deserve room to be tested.'],
  ['Kejelasan hari ini memudahkan keputusan esok.', 'Clarity today helps with tomorrow’s decisions.'],
  ['Kerja yang baik memberi ruang untuk saling memahami.', 'Good work leaves room to understand each other.'],
] as const;

export const dashboardGreeting = {
  id: { morning: 'Selamat pagi', midday: 'Selamat siang', afternoon: 'Selamat sore', night: 'Selamat malam' },
  en: { morning: 'Good morning', midday: 'Good afternoon', afternoon: 'Good afternoon', night: 'Good evening' },
} as const;
