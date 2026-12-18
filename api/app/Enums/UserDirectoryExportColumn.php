<?php

namespace App\Enums;

enum UserDirectoryExportColumn: string
{
    case Name = 'name';
    case ApplicationRole = 'application_role';
    case AccountStatus = 'account_status';
    case LastLoginAt = 'last_login_at';
    case CreatedAt = 'created_at';

    /** @var list<self> */
    public const array LEGACY = [self::Name, self::ApplicationRole, self::AccountStatus];

    public function heading(bool $indonesian, string $timeZone): string
    {
        return match ($this) {
            self::Name => $indonesian ? 'Nama' : 'Name',
            self::ApplicationRole => $indonesian ? 'Peran aplikasi' : 'Application role',
            self::LastLoginAt => $indonesian ? 'Login terakhir ('.$timeZone.')' : 'Last login ('.$timeZone.')',
            self::CreatedAt => $indonesian ? 'Dibuat ('.$timeZone.')' : 'Created ('.$timeZone.')',
            self::AccountStatus => $indonesian ? 'Status akun' : 'Account status',
        };
    }
}
