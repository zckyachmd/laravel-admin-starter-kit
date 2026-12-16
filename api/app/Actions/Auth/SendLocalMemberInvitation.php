<?php

namespace App\Actions\Auth;

use Illuminate\Mail\Transport\LogTransport;
use Monolog\Handler\StreamHandler;
use Monolog\Logger;
use RuntimeException;
use SensitiveParameter;
use Symfony\Component\Mime\Email;
use Throwable;

final class SendLocalMemberInvitation implements SendMemberInvitation
{
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url, bool $team = false): string
    {
        $path = storage_path('logs/member-invitation-preview-mail.log');

        try {
            clearstatcache(true, $path);
            if (is_link($path) || (file_exists($path) && (! is_file($path) || (fileperms($path) & 0777) !== 0600))) {
                throw new RuntimeException('Invitation preview log is not private.');
            }

            $logger = new Logger('invitation-preview', [new StreamHandler($path, filePermission: 0600, useLocking: true)]);
            (new LogTransport($logger))->send(
                (new Email)
                    ->from('invitations@example.test')
                    ->to($email)
                    ->subject($team ? 'Local team invitation preview' : 'Local account invitation preview')
                    ->text($team ? 'Sign in to accept or decline this team invitation: '.$url : 'Set up your Member account: '.$url),
            );

            return 'preview_log';
        } catch (Throwable) {
            // Never send transport exceptions, URLs or mailbox values to the application log.
            abort(503, __('invitations.unavailable'));
        }
    }
}
