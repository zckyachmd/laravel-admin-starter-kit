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
    reloadTitle: 'Halaman belum selesai dimuat', reloadDescription: 'Muat ulang halaman untuk membuka versi terbaru.', reload: 'Muat ulang halaman',
    offlineTitle: 'Koneksi internet terputus', offlineDescription: 'Sambungkan perangkat ke internet. Portal akan memeriksa akses secara otomatis saat koneksi kembali.',
    stillOffline: 'Belum tersambung. Periksa Wi-Fi atau data seluler.',
    unavailableTitle: 'Akses belum bisa diperiksa', unavailableDescription: 'Portal belum mendapat respons dari layanan akses. Coba lagi untuk melanjutkan.',
    check: 'Periksa lagi', retry: 'Coba lagi', checking: 'Memeriksa akses…',
  },
} as const;
