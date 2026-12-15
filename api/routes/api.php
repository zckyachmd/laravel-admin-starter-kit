<?php

use App\Http\Controllers\Api\V1\Portal\ListPortalActivity;
use App\Http\Controllers\Api\V1\Portal\PortalSettingsController;
use App\Http\Controllers\Api\V1\Portal\ReadAccessCatalog;
use App\Http\Controllers\Api\V1\Portal\ReadDiagnostics;
use App\Http\Controllers\Api\V1\System\HealthCheck;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\Access\PortalCapability;
use Illuminate\Support\Facades\Route;

Route::get('/v1/health', HealthCheck::class)->name('api.v1.health');

// Session API uses Laravel cookies, sessions and CSRF. Health is stateless.
Route::prefix('v1')->name('api.v1.')->middleware(['web', ApplySessionApiPolicy::class])->group(function (): void {
    Route::prefix('auth')->name('auth.')->group(__DIR__.'/api/v1/auth.php');

    Route::name('portal.')->middleware(['auth:web', 'can:access-admin'])->group(function (): void {
        Route::get('/access-catalog', ReadAccessCatalog::class)
            ->can(PortalCapability::ReadAccessCatalog->value)
            ->name('access-catalog');

        if (config('auth.access.role_definitions_allowed') === true) {
            Route::prefix('access')->name('access.')->group(__DIR__.'/api/v1/access.php');
        }

        Route::get('/settings', [PortalSettingsController::class, 'show'])->name('settings.show');
        Route::patch('/settings', [PortalSettingsController::class, 'update'])
            ->middleware([RequireXsrfToken::class, 'throttle:6,1,portal-settings:'])->name('settings.update');

        Route::get('/diagnostics', ReadDiagnostics::class)
            ->can(PortalCapability::ReadDiagnostics->value)
            ->name('diagnostics.show');

        Route::get('/activity', ListPortalActivity::class)
            ->can(PortalCapability::ReadActivity->value)
            ->name('activity.index');

        Route::prefix('users')->name('users.')->group(__DIR__.'/api/v1/users.php');
    });

    Route::prefix('account')->name('account.')
        ->middleware(['auth:web', 'can:access-admin', 'can:'.PortalCapability::ManageOwnAccount->value])
        ->group(__DIR__.'/api/v1/account.php');
});
