<?php

namespace App\Actions\Teams;

use App\Platform\Auth\CanonicalHttpsOrigin;
use App\Platform\Mail\ConfiguredMailer;
use Illuminate\Http\Request;

final class InvitationAvailability
{
    public static function preview(): bool
    {
        return config('auth.team_invitations.local_preview') === true && app()->environment('local', 'testing');
    }

    public static function enabled(): bool
    {
        return self::preview()
            || (self::deliveryMailer() !== null && self::canonicalHttpsOrigin());
    }

    public static function availableFor(Request $request): bool
    {
        $origin = config('app.url');
        if (! self::enabled() || config('app.debug') !== false || $request->getSchemeAndHttpHost() !== $origin) {
            return false;
        }

        return ! self::preview() || (
            preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && in_array($request->ip(), ['127.0.0.1', '::1'], true)
        );
    }

    public static function deliveryMailer(): ?string
    {
        return ConfiguredMailer::mailer();
    }

    private static function canonicalHttpsOrigin(): bool
    {
        return CanonicalHttpsOrigin::parseDns(config('app.url')) !== null;
    }
}
