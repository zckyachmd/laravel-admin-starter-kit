<?php

namespace App\Platform\WebPush;

final class WebPushEndpoint
{
    public const MAX_LENGTH = 2048;

    public static function allowed(string $endpoint): bool
    {
        if (strlen($endpoint) > self::MAX_LENGTH) {
            return false;
        }

        // Use exact, public browser push origins and narrow path shapes. Reject
        // ambiguous encodings, explicit ports, user info, queries and fragments.
        return preg_match(
            '~\Ahttps://(?:fcm\.googleapis\.com/(?:wp/|fcm/send/)|updates\.push\.services\.mozilla\.com/wpush/v[12]/|web\.push\.apple\.com/)[A-Za-z0-9_:-]{1,1900}\z~',
            $endpoint,
        ) === 1;
    }
}
