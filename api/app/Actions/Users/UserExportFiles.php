<?php

namespace App\Actions\Users;

use App\Models\UserDirectoryExport;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

final class UserExportFiles
{
    public static function configured(): bool
    {
        return config('filesystems.disks.s3.driver') === 's3'
            && filled(config('filesystems.disks.s3.bucket'));
    }

    public static function disk(): FilesystemAdapter
    {
        return Storage::disk('s3');
    }

    public static function remove(UserDirectoryExport $export): void
    {
        if (! self::disk()->delete($export->objectKey())) {
            throw new RuntimeException('Unable to remove a directory export.');
        }
    }
}
