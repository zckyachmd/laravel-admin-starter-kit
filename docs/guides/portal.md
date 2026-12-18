# Admin guide / Panduan admin

## First access / Akses pertama

**EN**: Complete the installation in the README, then run `php artisan app:install` inside `api/` on the application host. Enter the first administrator’s name, email, optional username, and a strong password when prompted. The first admin is created only on a fresh database with no existing users. Re-running the installer does not promote an existing account. Open the application URL and sign in with its email or username.

**ID**: Ikuti instalasi di README, lalu jalankan `php artisan app:install` dari folder `api/` di server aplikasi. Masukkan nama, email, nama pengguna (opsional), dan kata sandi kuat saat diminta. Akun admin pertama hanya dibuat pada database baru yang belum berisi pengguna. Menjalankan installer lagi tidak menaikkan akun lama menjadi admin. Buka URL aplikasi dan masuk dengan email atau nama pengguna admin tersebut.

## Sign-in and verification / Masuk dan verifikasi

**EN**: Sign in with an email or username and password. If **Sign in with a passkey** is available, choose it to switch the same form, then select **Continue with passkey** to open the browser or device prompt. If two-step verification is required, enter the current authenticator code or switch to an unused recovery code when available. Use **Forgot password?** only when shown; request a new link if the previous one has expired. On a private device, select **Remember me on this device** to keep the current session across restarts within the normal timeout. The theme button changes appearance without clearing the form.

**ID**: Masuk dengan email atau nama pengguna dan kata sandi. Jika **Masuk dengan passkey** tersedia, pilih untuk mengganti isi form, lalu tekan **Lanjutkan dengan passkey** agar browser atau perangkat memulai verifikasi. Jika verifikasi dua langkah diperlukan, masukkan kode terbaru dari aplikasi autentikator atau pilih kode cadangan yang belum digunakan. Pakai **Lupa kata sandi?** jika tersedia; minta tautan baru jika tautan sebelumnya kedaluwarsa. Di perangkat pribadi, centang **Ingat saya di perangkat ini** untuk mempertahankan sesi saat browser dibuka kembali, selama sesi belum kedaluwarsa. Tombol tema mengubah tampilan tanpa menghapus isian.

## Portal access requests / Pengajuan akses Portal

**EN**: If you are signed in and Portal confirms your account does not have access, explain the access you need without adding passwords or verification codes. Only one request can be awaiting review. Use **Refresh status** to see the result. An authorized administrator can open **User Directory → Portal access requests** and mark the request reviewed. This action does not grant any role. If you still lack access after review, you can submit a new request.

**ID**: Jika sudah masuk tetapi Portal memastikan akun belum punya akses, jelaskan kebutuhan akses tanpa menyertakan kata sandi atau kode verifikasi. Hanya satu pengajuan boleh menunggu tinjauan. Gunakan **Perbarui status** untuk mengecek hasil. Admin yang berizin bisa membuka **Data Pengguna → Pengajuan akses Portal** lalu menandai pengajuan sebagai sudah ditinjau. Tindakan itu tidak memberi peran. Jika akses masih belum tersedia setelah ditinjau, Anda boleh mengajukan lagi.

## Profil / Profile

**EN**: Open **Account → Profile** to edit your display name or photo. Profile and photo changes are confirmed with a toast. Use **Change email** separately for your sign-in address. If email delivery is unavailable, the dialog explains why you cannot send a verification link. If your session expires, sign in again before saving any changes.

**ID**: Buka **Akun → Profil** untuk mengubah nama tampilan atau foto. Perubahan profil dan foto dikonfirmasi lewat toast. Gunakan **Ganti email** untuk mengubah alamat masuk. Jika email tidak bisa dikirim, penjelasannya hanya muncul di dialog. Jika sesi berakhir, masuk lagi sebelum menyimpan perubahan.

## Preferences / Preferensi

**EN**: While signed in as an administrator, use **Preferences** to save the workspace language and theme for your own account. The defaults are English and **System**, which follows your device’s light or dark setting. An explicit `?lang=en` or `?lang=id` in the URL takes priority over the saved language for that page. Saving a workspace language leaves the visitor sign-in language unchanged. **Reduce motion** takes effect immediately on this browser or installed app; switching it off restores the device setting.

**ID**: Setelah masuk sebagai admin, gunakan **Preferensi** untuk menyimpan bahasa dan tema ruang kerja akun sendiri. Setelan awalnya adalah bahasa Inggris dan tema **Sistem**, yang mengikuti setelan terang atau gelap perangkat. Parameter `?lang=en` atau `?lang=id` di URL mengutamakan bahasa tersebut pada halaman itu. Menyimpan bahasa ruang kerja tidak mengubah bahasa halaman masuk bagi pengunjung. **Kurangi animasi** langsung berlaku di browser atau aplikasi terpasang ini; jika dimatikan, animasi kembali mengikuti perangkat.

**EN**: Use **Push notifications** in Preferences to allow or pause delivery to your registered devices. The in-app inbox is not affected. Device permission is enabled separately from the notifications menu.

**ID**: Gunakan **Notifikasi push** di Preferensi untuk mengizinkan atau menjeda pengiriman ke perangkat terdaftar. Kotak masuk di aplikasi tetap aktif. Aktifkan izin perangkat secara terpisah lewat menu notifikasi.

## Change password / Ganti kata sandi

**EN**: Open **Account → Security**. Enter your current password, a different new password, and its confirmation. Use at least 8 characters and no more than 72 UTF-8 bytes. After saving, sign in again with your new password on each device. This is not a forgotten-password flow.

**ID**: Buka **Akun → Keamanan**. Masukkan kata sandi lama, kata sandi baru yang berbeda, dan konfirmasinya. Gunakan minimal 8 karakter dan maksimal 72 byte UTF-8. Setelah menyimpan, masuk lagi dengan kata sandi baru di setiap perangkat. Ini bukan alur untuk lupa kata sandi.

## Recent sessions / Sesi terbaru

**EN**: In **Recent sessions**, find your current browser and other recent sign-ins. The time is the last recorded activity, not a live online indicator. To end another session, choose **End session** and confirm. To end the session you are using, choose **Sign out** instead. The section may be unavailable if the application does not use database-backed sessions.

**ID**: Di **Sesi terbaru**, kamu bisa melihat sesi browser ini dan sesi masuk lainnya. Waktu yang ditampilkan adalah aktivitas terakhir yang tercatat, bukan penanda sedang online. Untuk mengakhiri sesi lain, pilih **Akhiri sesi** dan konfirmasi. Untuk sesi yang sedang dipakai, pilih **Keluar**. Bagian ini mungkin tidak tersedia jika aplikasi tidak menyimpan sesi di database.

## User directory / Daftar pengguna

**EN**: Open **Users** from the workspace to find an account by name or email and filter active or disabled accounts. The list shows account access type and status. For a non-admin, use **Deactivate account** or **Activate account** and confirm. Deactivation ends the account’s existing sessions. Administrator accounts cannot be changed here. Only enabled administrators can open this directory.

**ID**: Buka **Pengguna** dari ruang kerja untuk mencari akun berdasarkan nama atau email dan memfilter akun aktif atau nonaktif. Daftar menampilkan jenis akses dan status akun. Untuk pengguna non-admin, pilih **Nonaktifkan akun** atau **Aktifkan akun**, lalu konfirmasi. Menonaktifkan akun mengakhiri sesi yang ada. Akun administrator tidak bisa diubah dari halaman ini. Hanya admin aktif yang bisa membukanya.

**EN**: In **Users**, open the selected account’s status history to review when it was activated or deactivated and who made each change. The history is read-only. If the person who made a change has been deleted, their name is unavailable.

**ID**: Di **Pengguna**, buka riwayat status akun yang dipilih untuk melihat kapan akun diaktifkan atau dinonaktifkan dan siapa yang mengubahnya. Riwayat ini hanya bisa dilihat. Jika akun orang yang membuat perubahan telah dihapus, namanya tidak tersedia.

**EN**: In **User Directory**, apply the filters and choose CSV or XLSX from **Export**. The application prepares the file in the background and notifies you when it is ready. It includes all matching records, not just loaded rows. The file always includes the name, plus account status and application role when visible. Teams and Security are not export fields. Exports are available to the requester for 24 hours and limited to 1,000 results. [Export setup and expiry](../development/user-exports.md).

**ID**: Di **Pengguna**, terapkan filter dan pilih CSV atau XLSX dari **Ekspor**. File disiapkan di latar belakang dan notifikasi muncul saat siap. Ekspor mencakup seluruh hasil, bukan hanya baris yang sudah dimuat. Nama selalu ikut; status akun dan peran aplikasi ikut saat kolomnya tampil. Tim dan Keamanan tidak ikut diekspor. Hanya pemohon yang bisa mengunduhnya selama 24 jam, maksimal 1.000 hasil. [Konfigurasi dan masa berlaku](../development/user-exports.md).

**Access / Akses**: Activating a Member lets that account authenticate, but it does not grant access to the admin workspace. Mengaktifkan Anggota mengizinkan akun untuk masuk, tetapi tidak memberikan akses ke ruang kerja admin.

## Sign out / Keluar

**EN**: Select **Sign out** to end the current session. Protected pages require you to sign in again.

**ID**: Pilih **Keluar** untuk mengakhiri sesi saat ini. Halaman yang dilindungi akan meminta kamu masuk lagi.

## Role access / Akses peran

**EN**: In **User Directory → Role access**, The overview shows whether the baseline Admin role can sign in and enter the workspace. It is not a complete list of application or team roles. Define and assign custom roles separately where the deployment allows it. Role changes and account status are separate operations.

**ID**: Di **Daftar Pengguna → Akses peran**, Ringkasan menunjukkan apakah peran dasar Admin dapat masuk dan membuka ruang kerja. Ini bukan daftar lengkap peran aplikasi atau tim. Kelola definisi dan penetapan peran khusus secara terpisah jika diizinkan oleh deployment. Perubahan peran terpisah dari status akun.

**EN**: An open role editor is tied to its account and the role revision. If another editor saves a change first, reload the role list and review the current definition before trying again. A conflict never automatically resends the earlier edit.

**ID**: Editor peran terikat pada akun dan revisi peran saat dibuka. Jika editor lain menyimpan perubahan lebih dulu, muat ulang daftar dan periksa definisi terbaru sebelum mencoba lagi. Editor tidak mengirim ulang perubahan lama secara otomatis.

## Instance Settings / Pengaturan Instans

**EN**: Open **Instance Settings** to pause team invitations, direct team additions, custom-role definitions, or custom-role assignments. Review changes and confirm using your current password and a fresh authenticator code if enrolled. A disabled switch means the deployment does not allow that feature. Pausing an option does not revoke earlier invites, assignments, or role grants.

**ID**: Buka **Pengaturan Instans** untuk menjeda pengiriman undangan baru, pengelolaan definisi peran khusus, atau penetapan peran khusus. Tinjau perubahan lalu konfirmasi dengan kata sandi saat ini dan kode autentikator yang baru jika sudah terdaftar. Switch yang tidak bisa diubah berarti fitur itu belum diizinkan oleh deployment. Menjeda fitur tidak membatalkan undangan, penetapan peran, atau izin yang sudah ada.

## Diagnostics / Diagnostik

**EN**: In **Administration → Diagnostics**, choose **Check now** to verify that the signed-in workspace can reach the application. **Database: not checked** means no database health test ran.

**ID**: Buka **Administrasi → Diagnostik**, lalu pilih **Periksa sekarang** untuk memeriksa apakah ruang kerja dapat menghubungi aplikasi. **Basis data: tidak diperiksa** berarti uji kondisi basis data tidak dijalankan.

## Team audit details / Detail jejak audit tim

**EN**: In the selected team's **Audit trail**, open a recorded event to see who acted, when, and which team or record it affected. Expand **Changes** when recorded before/after values are available. Fields not supplied by the authorized audit record are omitted. The application-level audit list remains separate.

**ID**: Di **Jejak audit** tim yang dipilih, buka peristiwa untuk melihat pelaku, waktu, serta tim atau catatan terkait. Buka **Perubahan** jika nilai sebelum dan sesudah tercatat. Kolom yang tidak disediakan oleh catatan audit berizin tidak ditampilkan. Daftar audit tingkat aplikasi tetap terpisah.

### Review a team invitation / Meninjau undangan tim

**EN:** Open a team invitation from Notifications, or from Pending team invitations if you do not yet have workspace access. Reading it does not accept it. Review the team and expiry, choose Accept or Decline, then confirm. Accepting adds team membership only; a team administrator can assign roles separately. The original email link still requires its existing recipient verification.

**ID:** Buka undangan di Notifikasi, atau di Undangan tim yang belum dijawab jika belum memiliki akses ruang kerja. Membaca tidak sama dengan menerima. Tinjau tim dan masa berlaku, pilih Terima atau Tolak, lalu konfirmasikan. Menerima hanya menambahkan keanggotaan tim; administrator tim dapat menetapkan peran secara terpisah. Tautan email asli masih menggunakan verifikasi penerima yang sama.
