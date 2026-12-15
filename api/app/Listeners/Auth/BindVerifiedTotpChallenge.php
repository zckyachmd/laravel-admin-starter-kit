<?php

namespace App\Listeners\Auth;

use App\Models\User;
use App\Platform\Auth\TotpContext;
use Illuminate\Http\Request;
use Laravel\Fortify\Events\TwoFactorAuthenticationChallenged;

final class BindVerifiedTotpChallenge
{
    public const FINGERPRINT_ATTRIBUTE = 'portal.verified_totp_fingerprint';

    public function handle(TwoFactorAuthenticationChallenged $event): void
    {
        $request = app(Request::class);

        if ($request->routeIs('api.v1.auth.login') && $event->user instanceof User) {
            // Fortify dispatches with the verified model, after any native rehash.
            $request->attributes->set(self::FINGERPRINT_ATTRIBUTE, TotpContext::fingerprint($event->user));
        }
    }
}
