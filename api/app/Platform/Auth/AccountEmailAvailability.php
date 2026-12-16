<?php

namespace App\Platform\Auth;

use Illuminate\Http\Request;
use Illuminate\Support\ConfigurationUrlParser;
use InvalidArgumentException;

final class AccountEmailAvailability
{
    public static function deliveryMailer(Request $request): ?string
    {
        $origin = config('app.url');
        $name = config('auth.account_email.mailer');
        if (config('auth.account_email.enabled') !== true || config('app.debug') !== false
            || config('session.secure') !== true || ! $request->isSecure() || $request->getSchemeAndHttpHost() !== $origin
            || preg_match('~\Ahttps://[a-z0-9.-]+(?::[0-9]{1,5})?\z~D', $origin) !== 1
            || ! is_string($name) || preg_match('/\A[a-zA-Z0-9_-]+\z/D', $name) !== 1 || config('mail.driver')) {
            return null;
        }
        $mailer = config('mail.mailers.'.$name);
        if (! is_array($mailer)) {
            return null;
        }
        try {
            $transport = isset($mailer['url']) ? (new ConfigurationUrlParser)->parseConfiguration($mailer)['driver'] ?? null
                : $mailer['transport'] ?? null;
        } catch (InvalidArgumentException) {
            return null;
        }

        return in_array($transport, ['smtp', 'ses', 'ses-v2', 'postmark', 'mailgun', 'resend'], true) ? $name : null;
    }
}
