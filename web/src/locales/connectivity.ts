export const connectivityCopy = {
  en: {
    offline: 'You’re offline. Reconnect to use features that need the server.',
    reconnecting: 'Connection detected. Checking server availability…',
    unreachable: 'You’re online, but the server isn’t reachable yet.',
    status: { connected: 'Online', checking: 'Checking', reconnecting: 'Checking', offline: 'Offline', unreachable: 'Unavailable' },
    retry: 'Check connection',
  },
  id: {
    offline: 'Koneksi terputus. Sambungkan kembali untuk memakai fitur yang memerlukan server.',
    reconnecting: 'Koneksi terdeteksi. Sedang memeriksa ketersediaan server…',
    unreachable: 'Koneksi tersedia, tetapi server belum bisa dijangkau.',
    status: { connected: 'Daring', checking: 'Memeriksa', reconnecting: 'Memeriksa', offline: 'Luring', unreachable: 'Tidak tersedia' },
    retry: 'Periksa koneksi',
  },
} as const;
