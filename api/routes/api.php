<?php

use App\Http\Controllers\Api\V1\Auth\ReadAuthCapabilities;
use App\Http\Controllers\Api\V1\System\HealthCheck;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Platform\Auth\Access\PortalCapability;
use Illuminate\Support\Facades\Route;

Route::get('/v1/health', HealthCheck::class)->name('api.v1.health');

// Public UI capabilities are request-aware but must not start or validate a session.
Route::get('/v1/auth/capabilities', ReadAuthCapabilities::class)
    ->middleware(ApplySessionApiPolicy::class)->name('api.v1.auth.capabilities');

// Session API uses Laravel cookies, sessions and CSRF. Health is stateless.
Route::prefix('v1')->name('api.v1.')->middleware(['web', ApplySessionApiPolicy::class])->group(function (): void {
    Route::prefix('auth')->name('auth.')->group(__DIR__.'/api/v1/auth.php');

    Route::name('portal.')->middleware(['auth:web', 'can:access-admin'])->group(function (): void {
        Route::group([], __DIR__.'/api/v1/portal.php');

        if (config('auth.access.role_definitions_allowed') === true) {
            Route::prefix('access')->name('access.')->group(__DIR__.'/api/v1/access.php');
        }

        Route::prefix('users')->name('users.')->group(__DIR__.'/api/v1/users.php');
    });

    Route::prefix('account')->name('account.')
        ->middleware(['auth:web', 'can:access-admin', 'can:'.PortalCapability::ManageOwnAccount->value])
        ->group(__DIR__.'/api/v1/account.php');
});
