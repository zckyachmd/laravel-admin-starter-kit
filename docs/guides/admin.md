# Admin guide / Panduan admin

## First access / Akses pertama

**EN**: Complete the installation in the README, then run `php artisan identity:provision-first-admin` inside `api/` on the application host. Enter the first administrator’s name, email and a strong password when prompted. This command only works on a fresh install with no existing users; it does not promote an existing account. Open the application URL and sign in with the new admin account.

**ID**: Ikuti instalasi di README, lalu jalankan `php artisan identity:provision-first-admin` dari folder `api/` di server aplikasi. Masukkan nama, email, dan kata sandi kuat saat diminta. Perintah hanya berjalan pada instalasi baru tanpa pengguna; akun lama tidak akan dinaikkan menjadi admin. Buka URL aplikasi dan masuk dengan akun admin tersebut.

## Profil / Profile

**EN**: In the dashboard’s **Account** panel, edit and save your display name. Your sign-in email stays the same. If your session expires, sign in again before saving any changes.

**ID**: Di bagian **Akun** pada dasbor, ubah dan simpan nama tampilan. Email untuk masuk tidak berubah. Jika sesi berakhir, masuk lagi sebelum menyimpan perubahan.

## Sign out / Keluar

**EN**: Select **Sign out** to end the current session. Protected pages require you to sign in again. Public registration, password recovery, multi-factor authentication, role management, and operations are not included in this checkpoint.

**ID**: Pilih **Keluar** untuk mengakhiri sesi saat ini. Halaman yang dilindungi akan meminta kamu masuk lagi. Pendaftaran publik, pemulihan kata sandi, autentikasi multi-faktor, pengelolaan peran, dan operasi belum tersedia pada tahap ini.
