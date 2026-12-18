export const userExportsCopy = {
    menu: 'Ekspor', csv: 'Ekspor CSV', xlsx: 'Ekspor XLSX',
    summary: (results: string) => results + ' akun cocok',
    queued: 'Ekspor dalam antrean', queuedHint: 'Cek notifikasi saat file siap diunduh.',
    requestFailed: 'Permintaan ekspor gagal', tooMany: 'Terlalu banyak permintaan ekspor. Coba lagi sebentar.',
    sessionChanged: 'Sesi berubah. Buka ulang halaman lalu coba lagi.',
    ready: 'Ekspor pengguna siap', expired: 'File ekspor sudah tidak tersedia', failed: 'Ekspor pengguna gagal disiapkan',
    empty: 'Tidak ada pengguna yang cocok dengan filter ini.', limit: 'Persempit filter hingga paling banyak 1.000 hasil.',
    unavailable: 'Cakupan ekspor yang dipilih sudah tidak tersedia.',
    expires: (at: string) => 'Tersedia sampai ' + at,
    download: 'Unduh', downloadFailed: 'Ekspor tidak bisa diunduh',
  } as const;
