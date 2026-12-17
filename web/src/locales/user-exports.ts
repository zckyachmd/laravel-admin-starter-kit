export const userExportsCopy = {
  en: {
    menu: 'Export', csv: 'Export CSV', xlsx: 'Export XLSX',
    summary: (results: string | undefined, filters: string) => [
      results && results + ' results', filters + (filters === '1' ? ' active filter' : ' active filters'),
    ].filter(Boolean).join(' · '),
    queued: 'Export requested', queuedHint: 'We’ll notify you in the application inbox when the file is ready.',
    requestFailed: 'Could not request the export', tooMany: 'Too many export requests. Try again shortly.',
    sessionChanged: 'Your session changed. Reopen the page and try again.',
    ready: 'User export ready', expired: 'User export expired', failed: 'Could not prepare the user export',
    empty: 'No users match these filters.', limit: 'Narrow your filters to 1,000 results or fewer.',
    unavailable: 'The selected export scope is no longer available.',
    download: 'Download', downloadFailed: 'Could not download the export',
  },
  id: {
    menu: 'Ekspor', csv: 'Ekspor CSV', xlsx: 'Ekspor XLSX',
    summary: (results: string | undefined, filters: string) => [
      results && results + ' hasil', filters + ' filter aktif',
    ].filter(Boolean).join(' · '),
    queued: 'Permintaan ekspor dibuat', queuedHint: 'Notifikasi akan muncul di inbox aplikasi saat file siap.',
    requestFailed: 'Permintaan ekspor gagal', tooMany: 'Terlalu banyak permintaan ekspor. Coba lagi sebentar.',
    sessionChanged: 'Sesi berubah. Buka ulang halaman lalu coba lagi.',
    ready: 'Ekspor pengguna siap', expired: 'Ekspor pengguna kedaluwarsa', failed: 'Ekspor pengguna gagal disiapkan',
    empty: 'Tidak ada pengguna yang cocok dengan filter ini.', limit: 'Persempit filter hingga paling banyak 1.000 hasil.',
    unavailable: 'Cakupan ekspor yang dipilih sudah tidak tersedia.',
    download: 'Unduh', downloadFailed: 'Ekspor tidak bisa diunduh',
  },
} as const;
