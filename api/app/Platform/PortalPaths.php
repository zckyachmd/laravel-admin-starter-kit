<?php

namespace App\Platform;

use InvalidArgumentException;

final class PortalPaths
{
    public static function prefix(): string
    {
        $prefix = config()->string('portal.prefix');

        if (! preg_match('/\A[a-z][a-z0-9-]*\z/', $prefix)
            || in_array($prefix, ['api', 'up', 'portal-assets'], true)) {
            throw new InvalidArgumentException('PORTAL_PREFIX must be a single, non-reserved URL segment.');
        }

        return $prefix;
    }

    public static function path(string $page): string
    {
        return '/'.self::prefix().'/'.$page;
    }
}
