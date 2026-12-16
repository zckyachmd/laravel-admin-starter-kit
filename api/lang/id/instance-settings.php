<?php

return [
    'modules' => [
        'team_invitations' => [
            'name' => 'Undangan tim',
            'description' => 'Jeda pengajuan, pengiriman, dan keputusan undangan tim. Tautan yang masih berlaku bisa dipakai setelah undangan diaktifkan kembali.',
        ],
    ],
    'onboarding' => [
        'team_direct_add' => [
            'name' => 'Penambahan anggota tim langsung',
            'description' => 'Izinkan administrator tim yang berwenang menambahkan akun terverifikasi tanpa persetujuan undangan.',
        ],
        'member_invitations' => [
            'name' => 'Undangan anggota',
            'description' => 'Izinkan administrator menerbitkan undangan penyiapan akun baru. Undangan yang sudah diterbitkan tetap bisa diterima.',
        ],
    ],
    'access' => [
        'role_definitions' => [
            'name' => 'Definisi peran khusus',
            'description' => 'Izinkan administrator membuat dan mengedit kumpulan izin khusus.',
        ],
        'role_assignments' => [
            'name' => 'Penetapan peran khusus',
            'description' => 'Izinkan administrator menetapkan atau melepas satu peran khusus untuk anggota. Ini tidak memberi akses portal admin.',
        ],
    ],
];
