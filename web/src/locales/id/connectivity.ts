export const connectivityCopy = {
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
    reload: 'Muat ulang halaman',
    stillOffline: 'Belum tersambung. Periksa Wi-Fi atau data seluler.',
    check: 'Periksa koneksi', retry: 'Coba lagi', checking: 'Memeriksa akses…',
  },
} as const;
