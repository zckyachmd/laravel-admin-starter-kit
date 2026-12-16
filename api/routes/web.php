<?php

use App\Http\Controllers\ReadAppManifest;
use App\Http\Controllers\ReadRobotsPolicy;
use App\Platform\PortalPaths;
use Illuminate\Support\Facades\Route;

// Nginx/Vite own React documents; Laravel exposes stateless runtime metadata.
Route::get('/robots.txt', ReadRobotsPolicy::class)->withoutMiddleware('web')->name('app.robots');
Route::get(PortalPaths::path('manifest.webmanifest'), ReadAppManifest::class)
    ->withoutMiddleware('web')
    ->name('app.manifest');
