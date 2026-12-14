<?php

use App\Http\Controllers\Account\ChangeAccountPassword;
use App\Http\Controllers\Account\UpdateAccountProfile;
use App\Http\Controllers\System\HealthCheck;
use App\Http\Middleware\BrowserApiResponse;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->name('api.v1.')->group(function (): void {
    Route::get('/health', HealthCheck::class)->name('health');

    // First-party browser API: use Laravel's encrypted cookies, session and CSRF.
    // Leave the health route and future stateless APIs outside this group.
    Route::middleware(['web', BrowserApiResponse::class])->group(function (): void {
        require __DIR__.'/api/auth.php';

        Route::prefix('account')->name('account.')
            ->middleware(['auth:web', 'can:access-admin'])
            ->group(function (): void {
                Route::patch('/profile', UpdateAccountProfile::class)
                    ->middleware('throttle:5,1,account-profile:')
                    ->name('profile.update');

                Route::put('/password', ChangeAccountPassword::class)
                    ->middleware('throttle:5,1,account-password:')
                    ->name('password.update');
            });
    });
});
