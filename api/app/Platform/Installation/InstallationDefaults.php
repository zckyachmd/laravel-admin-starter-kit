<?php

namespace App\Platform\Installation;

use DomainException;

final class InstallationDefaults
{
    public static function teamName(): string
    {
        $name = trim((string) config('installation.default_team_name'));
        if ($name === '' || mb_strlen($name) > 120 || preg_match('/[\x00-\x1f\x7f]/', $name) !== 0) {
            throw new DomainException('INSTALL_DEFAULT_TEAM_NAME must contain 1–120 characters without control characters.');
        }

        return $name;
    }
}
