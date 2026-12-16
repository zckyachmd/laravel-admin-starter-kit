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

export const teamSwitcherCopy = {
  en: {
    title: 'Switch team', back: 'Back to menu', workspace: 'Workspace', teams: 'Teams', instanceHelp: 'Application-wide access', switching: 'Switching…', help: 'Only workspaces you can access are shown.',
    instance: 'Application', readOnly: 'Read only', none: 'No active team', active: 'Active team', unavailable: 'This team is no longer available. Refresh the page to check your access.',
    failed: 'Couldn’t switch workspace', unchanged: 'Your current workspace is still active.', changed: 'Workspace switched', retry: 'Try again',
  },
  id: {
    title: 'Ganti tim', back: 'Kembali ke menu', workspace: 'Ruang kerja', teams: 'Tim', instanceHelp: 'Akses tingkat aplikasi', switching: 'Mengganti…', help: 'Hanya tim yang dapat kamu akses.',
    instance: 'Aplikasi', readOnly: 'Hanya baca', none: 'Belum ada tim aktif', active: 'Tim aktif', unavailable: 'Tim ini sudah tidak tersedia. Muat ulang halaman untuk memeriksa akses.',
    failed: 'Belum bisa berganti', unchanged: 'Ruang kerja sebelumnya masih aktif.', changed: 'Ruang kerja diganti', retry: 'Coba lagi',
  },
} as const;

export const teamDirectoryCopy = {
  en: { title: 'Team members', readOnly: 'Read-only access', search: 'Search members', apply: 'Search', waiting: 'Loading members…', unavailable: 'This team directory is unavailable.',
    empty: 'No matching members.', previous: 'Previous', next: 'Next', name: 'Name', email: 'Email', export: 'Download team directory' },
  id: { title: 'Anggota tim', readOnly: 'Akses hanya baca', search: 'Cari anggota', apply: 'Cari', waiting: 'Memuat anggota…', unavailable: 'Direktori tim tidak tersedia.',
    empty: 'Tidak ada anggota yang cocok.', previous: 'Sebelumnya', next: 'Selanjutnya', name: 'Nama', email: 'Email', export: 'Unduh direktori tim' },
} as const;
