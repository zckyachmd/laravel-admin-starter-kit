<?php

declare(strict_types=1);

use Aws\S3\Exception\S3Exception;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Storage;

require 'vendor/autoload.php';

$app = require 'bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (! $app->environment('local') || config('filesystems.disks.s3.endpoint') !== 'http://rustfs:9000') {
    fwrite(STDERR, "Dev S3 initialization requires the private RustFS endpoint.\n");
    exit(1);
}

$client = Storage::disk('s3')->getClient();
$bucket = config('filesystems.disks.s3.bucket');

for ($attempt = 0; $attempt < 30; $attempt++) {
    try {
        try {
            $client->headBucket(['Bucket' => $bucket, '@http' => ['connect_timeout' => 1, 'timeout' => 2]]);
        } catch (S3Exception $failure) {
            if ($failure->getStatusCode() !== 404) {
                throw $failure;
            }

            $client->createBucket(['Bucket' => $bucket, '@http' => ['connect_timeout' => 1, 'timeout' => 2]]);
        }

        exit(0);
    } catch (S3Exception $failure) {
        // The service may not be listening yet. Authentication errors are terminal.
        if (in_array($failure->getStatusCode(), [400, 401, 403], true)) {
            break;
        }

        sleep(1);
    }
}

fwrite(STDERR, "Dev RustFS bucket could not be initialized. Check the RustFS service.\n");
exit(1);
