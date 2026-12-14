<?php

namespace App\Actions\Account;

use Illuminate\Mail\Transport\LogTransport;
use Monolog\Handler\StreamHandler;
use Monolog\Logger;
use RuntimeException;
use SensitiveParameter;
use Symfony\Component\Mime\Email;
use Throwable;

class SendLocalRecoveryMessage implements SendRecoveryMessage
{
    public function __invoke(
        #[SensitiveParameter] string $email,
        #[SensitiveParameter] string $link,
    ): void {
        // No mail events, default mailer, network transport, or application log channel.
        $path = storage_path('logs/recovery-preview-mail.log');

        try {
            clearstatcache(true, $path);
            if (is_link($path) || (file_exists($path) && (! is_file($path) || (fileperms($path) & 0777) !== 0600))) {
                throw new RuntimeException('Local recovery preview log is not private.');
            }

            $handler = new StreamHandler($path, filePermission: 0600, useLocking: true);
            (new LogTransport(new Logger('local-recovery', [$handler])))->send(
                (new Email)
                    ->from('recovery@example.test')
                    ->to($email)
                    ->subject('Local password reset preview')
                    ->text('Reset password: '.$link),
            );
        } catch (Throwable) {
            throw new RuntimeException('Local recovery preview mail could not be written.');
        }
    }
}
