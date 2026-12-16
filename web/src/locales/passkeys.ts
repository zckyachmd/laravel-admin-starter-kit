export const passkeysCopy = {
  en: {
    manage: 'Manage passkeys',
    title: 'Passkeys', summary: 'Manage passkeys for your devices.', description: 'Register, check or remove a passkey while signed in. Keep your password and any required authenticator available.',
    unsupported: 'This browser cannot create or check passkeys on this connection.', loading: 'Loading passkeys…', empty: 'No passkeys registered.',
    name: 'Passkey name', password: 'Current password', enroll: 'Add passkey', verify: 'Check a passkey', remove: 'Remove',
    confirm: (name: string) => `Remove “${name}” from your account?`, cancel: 'Cancel', working: 'Waiting for passkey request…',
    saved: 'Passkey added.', verified: 'Your passkey works.', removed: 'Passkey removed.',
    failure: 'The passkey request could not be confirmed. Start a new request.',
    canceled: 'The browser request was canceled or expired.', checkPassword: 'Check your current password and try again.',
    unavailable: 'Passkeys are unavailable on this connection.', limit: 'Request expired or no more passkeys can be added.',
  },
  id: {
    manage: 'Kelola passkey',
    title: 'Passkey', summary: 'Kelola passkey pada perangkat.', description: 'Daftarkan, periksa, atau hapus passkey setelah masuk. Tetap siapkan kata sandi dan autentikator jika diwajibkan.',
    unsupported: 'Browser ini tidak dapat membuat atau memeriksa passkey pada koneksi ini.', loading: 'Memuat passkey…', empty: 'Belum ada passkey terdaftar.',
    name: 'Nama passkey', password: 'Kata sandi saat ini', enroll: 'Tambah passkey', verify: 'Periksa passkey', remove: 'Hapus',
    confirm: (name: string) => `Hapus “${name}” dari akun Anda?`, cancel: 'Batal', working: 'Menunggu permintaan passkey…',
    saved: 'Passkey ditambahkan.', verified: 'Passkey Anda berfungsi.', removed: 'Passkey dihapus.',
    failure: 'Permintaan passkey tidak dapat dikonfirmasi. Mulai permintaan baru.',
    canceled: 'Permintaan browser dibatalkan atau kedaluwarsa.', checkPassword: 'Periksa kata sandi saat ini dan coba lagi.',
    unavailable: 'Passkey tidak tersedia pada koneksi ini.', limit: 'Permintaan berakhir atau batas jumlah passkey tercapai.',
  },
};
