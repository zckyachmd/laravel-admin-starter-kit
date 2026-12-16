<?php

declare(strict_types=1);

use App\Actions\Account\AccountEmailAvailability;
use App\Http\Controllers\Api\V1\Auth\RegisterAccount;
use App\Http\Middleware\TrustDevelopmentTls;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Auth\TotpContext;
use App\Platform\Realtime\ReverbTransport;
use App\Platform\WebPush\WebPushConfiguration;
use Aws\S3\Exception\S3Exception;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

require 'vendor/autoload.php';

$app = require 'bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (! $app->environment('local') || config('app.dev_tls_proxy') !== 'web') {
    fwrite(STDERR, "Dev API preparation is only for the Docker development stack.\n");
    exit(1);
}

// Model the Compose gateway request. Vite checks the actual TLS files separately.
$request = Request::create((string) config('app.url'), server: ['REMOTE_ADDR' => '192.0.2.1']);
if ($request->isSecure()) {
    $request->attributes->set(TrustDevelopmentTls::class, true);
}

$warnIf = static function (bool $blocked, string $feature, string $action): void {
    if ($blocked) {
        fwrite(STDERR, "[dev] {$feature} unavailable: {$action}\n");
    }
};

$warnIf(config('auth.recovery.enabled') === true && ! RecoveryAvailability::enabled(),
    'Password recovery', 'use trusted loopback HTTPS with a hostname such as starter.localhost and keep Mailpit and the database queue configured.');
$warnIf(config('auth.account_email.enabled') === true
    && (AccountEmailAvailability::deliveryMailer($request) === null || AccountEmailAvailability::queueConnection() === null),
    'Email verification', 'use trusted loopback HTTPS and keep Mailpit and the database queue configured.');
$warnIf(config('auth.registration_enabled') === true && ! RegisterAccount::available($request),
    'Registration', 'use trusted loopback HTTPS and configure account email delivery and the database queue.');
$warnIf(config('auth.passkeys.enabled') === true && ! PasskeyContext::available($request),
    'Passkeys', 'use a supported localhost origin and configure a separate AUTH_PASSKEY_USER_HANDLE_SECRET.');
$warnIf(TotpContext::enrollmentRoutesConfigured() && ! TotpContext::canEnroll($request),
    '2FA setup', 'use trusted loopback HTTPS and keep secure database sessions enabled.');
$warnIf(config('web-push.enabled') === true && WebPushConfiguration::vapid() === null,
    'Web Push', 'configure development VAPID settings and an asynchronous queue.');
$warnIf(config('realtime.enabled') === true && ! ReverbTransport::enabled(),
    'Realtime', 'use the exact loopback origin and configure the development Reverb credentials.');

if (in_array('--check-features', $argv, true)) {
    exit(0);
}

if (config('filesystems.disks.s3.endpoint') !== 'http://rustfs:9000') {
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
