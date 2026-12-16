export const accessRequestCopy = {
  en: {
    title: 'Request Portal access', explanation: 'Use the form below to request access. An administrator will review it before access can be granted.',
    reason: 'Why do you need access?', reasonHelp: 'Do not include passwords, verification codes, or other sensitive information.', send: 'Send request', sending: 'Sending…', refresh: 'Refresh status',
    checking: 'Checking your request…', submitFailed: 'We couldn’t confirm whether the request was sent. Refresh its status before trying again.',
    loadFailed: 'We couldn’t check the request. Try refreshing its status.',
    chooseTeams: 'Choose teams', teamScope: 'Teams (optional)', teamOnlyScope: 'Teams', teamHelp: 'Select up to 10 teams. Each team reviews its request separately.', generalScope: 'General Portal access',
    noSelection: 'No teams selected. This request is for general Portal access.', selectAtLeastOne: 'Select at least one team.', teamSearch: 'Search teams', search: 'Search', teamsEmpty: 'No eligible teams found.',
    teamLoadFailed: 'Could not load teams. Try the search again.', selectedTeams: 'Selected teams', removeTeam: 'Remove', unavailableTeams: 'One or more selected teams are no longer available. Check your selection.',
    pendingConflict: 'A request for one of these scopes is already awaiting review. Check the list before retrying.',
    pending: 'Awaiting review', resolved: 'Reviewed', requestedAt: 'Requested', resolvedAt: 'Reviewed',
    canReapply: 'This request is closed. If you still need access, you can send another request.',
    adminTitle: 'Portal access requests', teamAdminTitle: 'Team access requests', adminDescription: 'Review requests from signed-in accounts. Closing a request does not change anyone’s access.',
    filter: 'Request status', emptyPending: 'There are no requests awaiting review.', emptyResolved: 'There are no reviewed requests.',
    resolve: 'Mark reviewed', confirm: 'Mark this request as reviewed? This does not grant Portal access.',
    cancel: 'Cancel', saving: 'Saving…', saved: 'Request marked as reviewed.',
    resolveFailed: 'We couldn’t confirm that this request was closed. Refresh the list before trying again.',
    previous: 'Previous', next: 'Next', page: 'Page',
  },
  id: {
    title: 'Ajukan akses Portal', explanation: 'Ajukan akses lewat formulir di bawah ini. Admin akan meninjau pengajuan sebelum akses bisa diberikan.',
    reason: 'Mengapa Anda membutuhkan akses?', reasonHelp: 'Jangan sertakan kata sandi, kode verifikasi, atau informasi sensitif lainnya.', send: 'Kirim pengajuan', sending: 'Mengirim…', refresh: 'Perbarui status',
    checking: 'Memeriksa pengajuan Anda…', submitFailed: 'Pengiriman pengajuan belum dapat dipastikan. Perbarui status sebelum mencoba lagi.',
    loadFailed: 'Status pengajuan belum dapat diperiksa. Coba perbarui status.',
    chooseTeams: 'Pilih tim', teamScope: 'Tim (opsional)', teamOnlyScope: 'Tim', teamHelp: 'Pilih hingga 10 tim. Tiap tim meninjau pengajuannya sendiri.', generalScope: 'Akses Portal umum',
    noSelection: 'Tidak ada tim yang dipilih. Pengajuan ini untuk akses Portal umum.', selectAtLeastOne: 'Pilih minimal satu tim.', teamSearch: 'Cari tim', search: 'Cari', teamsEmpty: 'Tidak ada tim yang bisa dipilih.',
    teamLoadFailed: 'Daftar tim belum bisa dimuat. Coba cari lagi.', selectedTeams: 'Tim dipilih', removeTeam: 'Hapus', unavailableTeams: 'Ada tim yang sudah tidak tersedia. Periksa pilihan Anda.',
    pendingConflict: 'Salah satu lingkup pengajuan sudah menunggu tinjauan. Periksa daftar sebelum mencoba lagi.',
    pending: 'Menunggu tinjauan', resolved: 'Sudah ditinjau', requestedAt: 'Diajukan', resolvedAt: 'Ditinjau',
    canReapply: 'Pengajuan ini sudah ditutup. Jika masih membutuhkan akses, Anda dapat mengajukan lagi.',
    adminTitle: 'Pengajuan akses Portal', teamAdminTitle: 'Pengajuan akses tim', adminDescription: 'Tinjau pengajuan dari akun yang sudah masuk. Menutup pengajuan tidak mengubah akses akun.',
    filter: 'Status pengajuan', emptyPending: 'Tidak ada pengajuan yang menunggu tinjauan.', emptyResolved: 'Belum ada pengajuan yang ditinjau.',
    resolve: 'Tandai ditinjau', confirm: 'Tandai pengajuan ini sebagai sudah ditinjau? Tindakan ini tidak memberi akses Portal.',
    cancel: 'Batal', saving: 'Menyimpan…', saved: 'Pengajuan ditandai sudah ditinjau.',
    resolveFailed: 'Penutupan pengajuan belum dapat dipastikan. Perbarui daftar sebelum mencoba lagi.',
    previous: 'Sebelumnya', next: 'Selanjutnya', page: 'Halaman',
  },
} as const;

export function accessRequestDate(locale: 'en' | 'id', timestamp: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp));
}
