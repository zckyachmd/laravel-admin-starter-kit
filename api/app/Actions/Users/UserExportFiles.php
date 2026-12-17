<?php

namespace App\Actions\Users;

use App\Models\UserDirectoryExport;
use Illuminate\Filesystem\AwsS3V3Adapter;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Throwable;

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

    /** @param resource $stream */
    public static function put(UserDirectoryExport $export, $stream): void
    {
        try {
            $disk = self::disk();
            if ($disk instanceof AwsS3V3Adapter) {
                // No canned ACL: compatible with bucket-owner-enforced S3 and a private bucket policy.
                $client = $disk->getClient();
                $client->execute($client->getCommand('PutObject', [
                    'Bucket' => config('filesystems.disks.s3.bucket'),
                    'Key' => $disk->path($export->objectKey()),
                    'Body' => $stream,
                    'ContentType' => $export->contentType(),
                ]));

                return;
            }

            if (! $disk->writeStream($export->objectKey(), $stream, ['mimetype' => $export->contentType()])) {
                throw new RuntimeException('Unable to store a directory export.');
            }
        } catch (Throwable) {
            // Provider exceptions can include signed URLs and internal storage information.
            throw new RuntimeException('Unable to store a directory export.');
        }
    }

    public static function remove(UserDirectoryExport $export): void
    {
        try {
            if (self::disk()->delete($export->objectKey())) {
                return;
            }
        } catch (Throwable) {
            // Keep provider-specific URLs and credential details out of failed job logs.
        }

        throw new RuntimeException('Unable to remove a directory export.');
    }
}
