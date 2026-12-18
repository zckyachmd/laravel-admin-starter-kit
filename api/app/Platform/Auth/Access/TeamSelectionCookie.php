<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;

final class TeamSelectionCookie
{
    public const NAME = 'portal_team_selection';

    public static function issue(Request $request, User $user, ?string $teamId): Cookie
    {
        $expiresAt = now()->addMinutes((int) config('session.lifetime'))->timestamp;

        // Laravel's web middleware encrypts this dedicated cookie. Ordinary responses never write it.
        return new Cookie(
            self::NAME,
            json_encode([self::binding($request, $user), $teamId, $expiresAt], JSON_THROW_ON_ERROR),
            $expiresAt,
            '/api/v1/auth',
            null,
            config('session.secure') === true || $request->isSecure(),
            true,
            false,
            Cookie::SAMESITE_STRICT,
        );
    }

    public static function read(Request $request, User $user): ?string
    {
        $cookie = $request->cookie(self::NAME);
        if (! is_string($cookie) || strlen($cookie) > 160) {
            return null;
        }

        $payload = json_decode($cookie, true, 2);
        if (! is_array($payload) || ! array_is_list($payload) || count($payload) !== 3) {
            return null;
        }

        [$binding, $teamId, $expiresAt] = $payload;
        if (! is_string($binding) || ! hash_equals(self::binding($request, $user), $binding)
            || ! is_int($expiresAt) || $expiresAt <= now()->timestamp) {
            return null;
        }

        return is_string($teamId) && PublicIds::valid($teamId) ? $teamId : null;
    }

    private static function binding(Request $request, User $user): string
    {
        return hash('sha256', $request->session()->getId().':'.$user->getAuthIdentifier());
    }
}
