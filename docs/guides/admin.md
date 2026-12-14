# Admin guide / Panduan admin

## First access / Akses pertama

**EN**: Complete the installation in the README, then run `php artisan app:install` inside `api/` on the application host. Enter the first administrator’s name, email and a strong password when prompted. The first admin is created only on a fresh database with no existing users. Re-running the installer does not promote an existing account. Open the application URL and sign in with the new admin account.

**ID**: Ikuti instalasi di README, lalu jalankan `php artisan app:install` dari folder `api/` di server aplikasi. Masukkan nama, email, dan kata sandi kuat saat diminta. Akun admin pertama hanya dibuat pada database baru yang belum berisi pengguna. Menjalankan installer lagi tidak menaikkan akun lama menjadi admin. Buka URL aplikasi dan masuk dengan akun admin tersebut.

## Profil / Profile

**EN**: In the dashboard’s **Account** panel, edit and save your display name. Your sign-in email stays the same. If your session expires, sign in again before saving any changes.

**ID**: Di bagian **Akun** pada dasbor, ubah dan simpan nama tampilan. Email untuk masuk tidak berubah. Jika sesi berakhir, masuk lagi sebelum menyimpan perubahan.

## Change password / Ganti kata sandi

**EN**: Open **Security** in the dashboard. Enter your current password, a different new password, and its confirmation. Use at least 16 characters and no more than 72 UTF-8 bytes. After saving, sign in again with your new password on each device. This is not a forgotten-password flow.

**ID**: Buka **Keamanan** di dasbor. Masukkan kata sandi lama, kata sandi baru yang berbeda, dan konfirmasinya. Gunakan minimal 16 karakter dan maksimal 72 byte UTF-8. Setelah menyimpan, masuk lagi dengan kata sandi baru di setiap perangkat. Ini bukan alur untuk lupa kata sandi.

## Sign out / Keluar

**EN**: Select **Sign out** to end the current session. Protected pages require you to sign in again. Public registration, password recovery, multi-factor authentication, role management, and operations are not included in this checkpoint.

**ID**: Pilih **Keluar** untuk mengakhiri sesi saat ini. Halaman yang dilindungi akan meminta kamu masuk lagi. Pendaftaran publik, pemulihan kata sandi, autentikasi multi-faktor, pengelolaan peran, dan operasi belum tersedia pada tahap ini.
