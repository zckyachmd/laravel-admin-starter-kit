export const errorPagesCopy = {
  offline: { status: 'Perangkat offline', title: 'Koneksi internet terputus', description: 'Periksa Wi-Fi atau data seluler. Portal akan memeriksa lagi saat koneksi kembali.' },
  unavailable: { status: 'Layanan tidak merespons', title: 'Akses belum bisa diperiksa', description: 'Layanan akses belum merespons. Coba lagi dalam beberapa saat.' },
  reload: { status: 'Perlu dimuat ulang', title: 'Muat ulang halaman ini', description: 'Versi aplikasi yang dibutuhkan belum bisa dibuka. Muat ulang untuk melanjutkan.' },
  notFound: { status: 'Tautan tidak tersedia', title: 'Halaman tidak ditemukan', description: 'Tautannya mungkin sudah berubah atau tidak lagi tersedia.' },
  disabled: { status: 'Halaman tidak tersedia', title: 'Halaman ini tidak tersedia', description: 'Kembali ke awal untuk melanjutkan di Portal.' },
  runtime: { status: 'Gangguan aplikasi', title: 'Terjadi kendala', description: 'Halaman ini belum bisa dibuka. Coba lagi atau hubungi admin jika kendala berlanjut.' },
  back: 'Kembali ke awal',
  retry: 'Coba lagi',
  device: 'Perangkat',
  service: 'Layanan portal',
} as const;
