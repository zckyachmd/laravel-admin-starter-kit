<?php

namespace App\Platform;

use InvalidArgumentException;

final class PortalPaths
{
    public static function prefix(): string
    {
        $prefix = config()->string('portal.prefix');

        if (($prefix !== '' && ! preg_match('/\A[a-z][a-z0-9-]*\z/', $prefix))
            || in_array($prefix, ['api', 'up', 'portal-assets'], true)) {
            throw new InvalidArgumentException('PORTAL_PREFIX must be empty or a single, non-reserved URL segment.');
        }

        return $prefix;
    }

    public static function path(string $page): string
    {
        $prefix = self::prefix();

        return ($prefix === '' ? '' : '/'.$prefix).'/'.$page;
    }
}
