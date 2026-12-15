export const settingsCopy = {
  en: {
    title: 'Portal settings', description: 'Choose which capabilities admins can use. Deployment configuration sets what can be enabled here.',
    unavailable: 'Unavailable on this deployment.', on: 'On', off: 'Off', loading: 'Loading portal settings…',
    save: 'Review changes', proof: 'Confirm settings changes', password: 'Confirm your current password', totp: 'Authenticator code',
    submit: 'Save changes', saving: 'Saving…', cancel: 'Cancel', retry: 'Reload settings', done: 'Portal settings saved.',
    forbidden: 'You do not have permission to manage portal settings.',
    unavailablePage: 'Portal settings are unavailable on this deployment.',
    failed: 'Could not load portal settings. Try again.',
    writeFailed: 'The change could not be confirmed. Reload settings to see what is saved.',
    conflict: 'These settings cannot be saved together or availability changed. Reload settings and review your changes.',
    stale: 'The security check expired. Re-enter your credentials before retrying.',
    badPassword: 'Enter your current password again.',
    badTotp: 'Enter a fresh six-digit authenticator code and your password.',
  },
  id: {
    title: 'Pengaturan portal', description: 'Pilih fitur yang dapat digunakan admin. Konfigurasi deployment menentukan fitur yang bisa diaktifkan di sini.',
    unavailable: 'Tidak tersedia pada deployment ini.', on: 'Aktif', off: 'Nonaktif', loading: 'Memuat pengaturan portal…',
    save: 'Tinjau perubahan', proof: 'Konfirmasi perubahan pengaturan', password: 'Konfirmasi kata sandi saat ini', totp: 'Kode autentikator',
    submit: 'Simpan perubahan', saving: 'Menyimpan…', cancel: 'Batal', retry: 'Muat ulang pengaturan', done: 'Pengaturan portal tersimpan.',
    forbidden: 'Anda tidak memiliki izin mengelola pengaturan portal.',
    unavailablePage: 'Pengaturan portal tidak tersedia pada deployment ini.',
    failed: 'Pengaturan portal tidak dapat dimuat. Coba lagi.',
    writeFailed: 'Perubahan belum dapat dipastikan. Muat ulang untuk melihat pengaturan yang tersimpan.',
    conflict: 'Pengaturan ini tidak bisa disimpan bersamaan atau ketersediaannya berubah. Muat ulang dan tinjau perubahan.',
    stale: 'Pemeriksaan keamanan kedaluwarsa. Masukkan kembali kredensial sebelum mencoba lagi.',
    badPassword: 'Masukkan kembali kata sandi saat ini.',
    badTotp: 'Masukkan kode autentikator enam digit yang baru dan kata sandi Anda.',
  },
} as const;

export const settingsTitle = { en: settingsCopy.en.title, id: settingsCopy.id.title };
