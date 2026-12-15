export const accessRequestCopy = {
  en: {
    title: 'Request Portal access', explanation: 'Use the form below to request access. An administrator will review it before access can be granted.',
    reason: 'Why do you need access?', reasonHelp: 'Do not include passwords, verification codes, or other sensitive information.', send: 'Send request', sending: 'Sending…', refresh: 'Refresh status',
    checking: 'Checking your request…', submitFailed: 'We couldn’t confirm whether the request was sent. Refresh its status before trying again.',
    loadFailed: 'We couldn’t check the request. Try refreshing its status.',
    pending: 'Awaiting review', resolved: 'Reviewed', requestedAt: 'Requested', resolvedAt: 'Reviewed',
    canReapply: 'This request is closed. If you still need access, you can send another request.',
    adminTitle: 'Portal access requests', adminDescription: 'Review requests from signed-in accounts. Closing a request does not change anyone’s access.',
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
    pending: 'Menunggu tinjauan', resolved: 'Sudah ditinjau', requestedAt: 'Diajukan', resolvedAt: 'Ditinjau',
    canReapply: 'Pengajuan ini sudah ditutup. Jika masih membutuhkan akses, Anda dapat mengajukan lagi.',
    adminTitle: 'Pengajuan akses Portal', adminDescription: 'Tinjau pengajuan dari akun yang sudah masuk. Menutup pengajuan tidak mengubah akses akun.',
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
