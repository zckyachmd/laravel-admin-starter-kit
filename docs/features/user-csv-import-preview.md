# User CSV preview and create-only import (draft)

In User Directory, choose **Preview user CSV**, select a file, and choose
**Validate file**. Review the line results, check the confirmation, and choose
**Create new Members**. Changing the file clears the preview and confirmation.
Apply sends the same file again for validation. A batch can contain up to 25
valid candidates within the 256 KiB and 1,000 data-line CSV limits. Split a larger
batch before applying.

Valid new addresses create inactive Members. Registered addresses are skipped
case-insensitively without changing the existing account. Unrelated invalid rows
are rejected individually. The result shows batch counts, line numbers, and
reasons for skips and rejections. If the response is lost, retrying cannot create
another account with the same normalized email. Each accepted attempt has its
own batch record.

Every created account receives its own random password, stored as a hash. The
import sends no messages and provides no credential delivery or account
activation workflow.

### Bahasa Indonesia

Di **Daftar Pengguna**, pilih **Pratinjau CSV pengguna**, pilih berkas, lalu
pilih **Validasi berkas**. Periksa hasil per baris, centang konfirmasi, lalu
pilih **Buat Anggota baru**. Saat berkas diganti, pratinjau dan konfirmasi
dihapus. Berkas yang sama divalidasi ulang saat impor. Batas tiap impor adalah
25 kandidat valid, 256 KiB, dan 1.000 baris data. Gunakan CSV UTF-8 dengan
`name,email` pada baris pertama.

Alamat baru yang valid menghasilkan Anggota nonaktif. Email terdaftar dilewati
tanpa membedakan huruf besar dan kecil, dan akun lama tetap utuh. Baris tidak
valid ditolak secara terpisah. Hasil menampilkan jumlah, nomor baris, dan
alasan. Jika respons terputus, mengulang berkas tidak membuat akun ganda.
Setiap akun baru mendapat kata sandi acak tersendiri yang disimpan sebagai
hash. Impor ini tidak mengirim pesan dan tidak mencakup aktivasi akun.
Riwayat hanya menyimpan ID admin, waktu, dan jumlah per hasil.

## Browser API

`POST /api/v1/admin/users/import/preview` requires the existing enabled-admin
gate, same-origin browser middleware and the CSRF token header. It accepts one
multipart `file` field, returns private/no-store JSON, and reports file-level
errors under `errors.file`. The application doesn't move or retain the PHP
temporary upload, write user/audit records, or log rows. Normal browser session
handling is unchanged.

The draft template
is UTF-8 (optional BOM), comma-delimited, with an exact `name,email` header. Use
LF or CRLF and doubled quotes inside quoted fields. Each row occupies one
physical line. Files are limited to 256 KiB and 1,000 data lines; blank lines
count toward the limit but do not produce preview rows.

Names are required, at most 255 characters, and contain no control characters.
Emails are required, ASCII email addresses, at most 254 bytes, and compared
case-insensitively within the file. All rows sharing a normalized email are
flagged, so there is no implicit first-row-wins rule. A wrong header, invalid
encoding or file-level limit yields no rows. For other files, each preview row
returns its physical line number and either normalized fields or error codes.
Nothing is persisted, sent or logged by the parser.

The directory export contains Name, Role and Status and uses a different schema.

`POST /api/v1/admin/users/import/apply` uses the same origin, enabled-admin and
explicit CSRF checks as preview and limits apply to five requests per minute.
Send multipart `file` and `confirmation=create-only`. File and confirmation
errors use HTTP 422. The create and audit writes share one transaction. An
unexpected write failure rolls back the batch.

`GET /api/v1/admin/users/import/history` returns the latest 25 batches to enabled
administrators. The audit table stores the batch ID, actor ID, UTC time and
three aggregate counts. Apply outcomes contain line numbers and reason codes.
The application does not retain uploaded files or audit row contents, email
addresses, names, or passwords.

## Historical verification for the preview increment

On the login/navigation baseline `ac926eb`, all 113 PHP tests and 119 web tests passed, as did TypeScript, OpenAPI drift and the production build. The live Mac browser used an isolated SQLite account and uploaded a synthetic CSV: the screen showed one valid row and one invalid email at the correct line, no Apply action, and an unchanged directory. Closing cleared the preview. Browser sign-out passed. These checks cover the preview increment.

MySQL 8.4.13 Docker also passed the seven focused parser and preview tests (35 assertions). Temporary browser fixtures, preview and database were removed.

Open **Import history / Riwayat impor** in User Directory to review the 25
most recent batch summaries. This view shows only batch ID, local display
time and created/skipped/rejected counts; uploaded rows are not saved.
