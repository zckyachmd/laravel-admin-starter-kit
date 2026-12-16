export const teamAdmissionCopy = {
  en: {
    invite: { title: 'Invite member', description: 'Invite someone who already has an active account. They must accept to join; no role is assigned.', done: 'Invitation request received. Eligible accounts will receive an email.' },
    add: { title: 'Add directly', description: 'Add a registered user to this team without waiting for acceptance. Assign a role separately.', done: 'Team membership is active. No role was assigned.' },
    email: 'Registered email', password: 'Your password', code: 'Authenticator code', cancel: 'Cancel', busy: 'Submitting…',
    unavailable: 'This action is no longer available.', target: 'This account is not eligible to join this team.',
    invalid: 'Check the email and your verification details.', failed: 'Could not complete the request. Try again.',
  },
  id: {
    invite: { title: 'Undang anggota', description: 'Undang pengguna yang sudah punya akun aktif. Mereka harus menerima undangan untuk bergabung; peran tidak ditetapkan.', done: 'Permintaan undangan diterima. Akun yang memenuhi syarat akan menerima email.' },
    add: { title: 'Tambahkan langsung', description: 'Tambahkan pengguna terdaftar ke tim ini tanpa menunggu persetujuan. Tetapkan peran secara terpisah.', done: 'Keanggotaan tim aktif. Belum ada peran yang ditetapkan.' },
    email: 'Email terdaftar', password: 'Kata sandi Anda', code: 'Kode autentikator', cancel: 'Batal', busy: 'Mengirim…',
    unavailable: 'Tindakan ini tidak lagi tersedia.', target: 'Akun ini tidak memenuhi syarat untuk bergabung ke tim.',
    invalid: 'Periksa email dan detail verifikasi Anda.', failed: 'Permintaan tidak dapat diselesaikan. Coba lagi.',
  },
} as const;
