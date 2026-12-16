<?php

namespace App\Platform\Auth;

use Illuminate\Http\Request;

final class AccountEmailAvailability
{
    public static function deliveryMailer(Request $request): ?string
    {
        $origin = config('app.url');
        if (config('auth.account_email.enabled') !== true || config('app.debug') !== false
            || config('session.secure') !== true || ! $request->isSecure() || $request->getSchemeAndHttpHost() !== $origin
            || preg_match('~\Ahttps://[a-z0-9.-]+(?::[0-9]{1,5})?\z~D', $origin) !== 1) {
            return null;
        }

        return AccountMail::mailer();
    }
}
