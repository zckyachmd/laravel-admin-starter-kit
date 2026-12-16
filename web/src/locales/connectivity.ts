export const connectivityCopy = {
  en: {
    offline: 'You’re offline. Portal will check again when your internet connection returns.',
    reconnecting: 'Connection detected. Checking server availability…',
    unreachable: 'You’re online, but the server isn’t reachable yet.',
    status: { connected: 'Online', checking: 'Checking', reconnecting: 'Checking', offline: 'Offline', unreachable: 'Unavailable' },
    services: {
      app: 'App', websocket: 'WebSocket', degraded: 'Limited',
      realtime: { connecting: 'Connecting', connected: 'Connected', unavailable: 'Unavailable' },
    },
    retry: 'Check connection',
    restored: 'Reconnected',
    screen: {
      offlineTitle: 'You’re offline', offlineDescription: 'Connect this device to the internet. Portal will check access automatically when you’re back online.',
      stillOffline: 'Still offline. Check Wi-Fi or mobile data.',
      unavailableTitle: 'Could not check access', unavailableDescription: 'Portal hasn’t received a response from the access service. Try again to continue.',
      check: 'Check again', retry: 'Try again', checking: 'Checking access…',
    },
  },
  id: {
    offline: 'Koneksi terputus. Portal akan memeriksa ulang saat internet tersambung kembali.',
    reconnecting: 'Koneksi terdeteksi. Sedang memeriksa ketersediaan server…',
    unreachable: 'Koneksi tersedia, tetapi server belum bisa dijangkau.',
    status: { connected: 'Daring', checking: 'Memeriksa', reconnecting: 'Memeriksa', offline: 'Luring', unreachable: 'Tidak tersedia' },
    services: {
      app: 'Aplikasi', websocket: 'WebSocket', degraded: 'Terganggu',
      realtime: { connecting: 'Menyambungkan', connected: 'Tersambung', unavailable: 'Tidak tersedia' },
    },
    retry: 'Periksa koneksi',
    restored: 'Berhasil tersambung kembali',
    screen: {
      offlineTitle: 'Koneksi internet terputus', offlineDescription: 'Sambungkan perangkat ke internet. Portal akan memeriksa akses secara otomatis saat koneksi kembali.',
      stillOffline: 'Belum tersambung. Periksa Wi-Fi atau data seluler.',
      unavailableTitle: 'Akses belum bisa diperiksa', unavailableDescription: 'Portal belum mendapat respons dari layanan akses. Coba lagi untuk melanjutkan.',
      check: 'Periksa lagi', retry: 'Coba lagi', checking: 'Memeriksa akses…',
    },
  },
} as const;
