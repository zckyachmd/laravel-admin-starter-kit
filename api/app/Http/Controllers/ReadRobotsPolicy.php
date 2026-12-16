<?php

namespace App\Http\Controllers;

use App\Platform\PortalPaths;
use Illuminate\Http\Response;

final class ReadRobotsPolicy
{
    // Bare routes reserved for the administrative workspace when it has no prefix.
    private const DOCUMENTS = [
        'login', 'register', 'forgot-password', 'reset-password', 'accept-team-invitation',
        'dashboard', 'users', 'roles', 'teams', 'access-requests', 'activity', 'audit-trail', 'settings', 'diagnostics', 'help', 'account',
    ];

    public function __invoke(): Response
    {
        $prefix = PortalPaths::prefix();
        $paths = $prefix === '' ? self::DOCUMENTS : [$prefix];
        $rules = ['User-agent: *'];

        foreach ($paths as $path) {
            // Match the route, its query variants and descendants, not siblings like /login-help.
            array_push($rules, "Disallow: /{$path}$", "Disallow: /{$path}?", "Disallow: /{$path}/");
        }

        return response(implode("\n", $rules)."\n", 200, [
            'Content-Type' => 'text/plain; charset=UTF-8',
            'Cache-Control' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
