<?php

use App\Http\Controllers\ReadAppManifest;
use App\Platform\PortalPaths;
use Illuminate\Support\Facades\Route;

// Nginx/Vite own the React document; Laravel supplies only runtime install metadata.
Route::get(PortalPaths::path('manifest.webmanifest'), ReadAppManifest::class)
    ->withoutMiddleware('web')
    ->name('app.manifest');
