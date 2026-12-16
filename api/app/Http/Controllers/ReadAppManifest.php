<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;

final class ReadAppManifest
{
    public function __invoke(): JsonResponse
    {
        $name = config()->string('app.public_name');

        // Relative identity, launch URL and scope stay stable across branding changes.
        return response()->json([
            'id' => './',
            'name' => $name,
            'short_name' => $name,
            'description' => 'Open the administrative workspace in its own window.',
            'start_url' => './dashboard',
            'scope' => './',
            'display' => 'standalone',
            'background_color' => '#f6f7f9',
            'theme_color' => '#f6f7f9',
            'icons' => array_map(static fn (int $size): array => [
                'src' => "/portal-assets/icons/icon-{$size}.png",
                'sizes' => "{$size}x{$size}",
                'type' => 'image/png',
                'purpose' => 'any maskable',
            ], [192, 512]),
        ])->withHeaders([
            'Content-Type' => 'application/manifest+json',
            'Cache-Control' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
