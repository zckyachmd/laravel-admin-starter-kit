<?php

return [
    'fallback' => 'Jika tombol tidak berfungsi, salin tautan ini ke browser:',
    'account_email' => [
        'subject' => 'Konfirmasi alamat email',
        'title' => 'Konfirmasi alamat email',
        'body' => 'Konfirmasikan bahwa alamat email ini milik Anda. Jika diminta, masuk dengan akun Anda saat ini.',
        'action' => 'Konfirmasi alamat email',
        'expiry' => 'Jika tautan sudah kedaluwarsa, minta tautan baru dari pengaturan akun.',
        'security' => 'Jika Anda tidak meminta ini, abaikan email ini. Alamat email Anda tidak akan berubah tanpa konfirmasi.',
    ],
    'password_recovery' => [
        'subject' => 'Atur ulang kata sandi',
        'title' => 'Atur ulang kata sandi',
        'body' => 'Kami menerima permintaan untuk mengatur ulang kata sandi Anda. Gunakan tautan pribadi ini untuk membuat kata sandi baru.',
        'action' => 'Atur ulang kata sandi',
        'expiry' => 'Jika tautan sudah kedaluwarsa, minta tautan baru dari halaman masuk.',
        'security' => 'Jika Anda tidak meminta ini, abaikan email ini. Kata sandi Anda tidak akan berubah.',
    ],
    'team_invitation' => [
        'subject' => 'Anda diundang bergabung ke tim',
        'title' => 'Bergabung ke tim',
        'body' => 'Anda menerima undangan untuk bergabung ke tim. Masuk dengan akun yang sudah terdaftar di alamat email ini untuk menerima atau menolak.',
        'action' => 'Lihat undangan',
        'expiry' => 'Jika undangan sudah kedaluwarsa, minta undangan baru kepada pengirim.',
        'security' => 'Jika tidak mengenali undangan ini, Anda bisa mengabaikannya.',
    ],
];
