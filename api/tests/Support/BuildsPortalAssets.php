<?php

namespace Tests\Support;

use Illuminate\Support\Facades\File;

trait BuildsPortalAssets
{
    private function buildPortalFixture(string $public): void
    {
        $build = $public.'/portal-assets';
        File::ensureDirectoryExists($build.'/assets');
        File::put($build.'/assets/index-fixture.js', 'export {};');
        File::put($build.'/assets/index-fixture.css', 'body {}');
        File::put($build.'/manifest.json', json_encode([
            'index.html' => ['src' => 'index.html', 'file' => 'assets/index-fixture.js', 'css' => ['assets/index-fixture.css']],
            'assets/index-fixture.css' => ['file' => 'assets/index-fixture.css'],
        ], JSON_THROW_ON_ERROR));
    }
}
