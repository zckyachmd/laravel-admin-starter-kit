<?php

use App\Http\Controllers\Portal\ShowPortal;
use App\Http\Middleware\RequireInvitationContext;
use App\Http\Middleware\RequireRecoveryContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

$portalPrefix = config()->string('portal.prefix');
if (! preg_match('/\A[a-z][a-z0-9-]*\z/', $portalPrefix)
    || in_array($portalPrefix, ['api', 'up', 'portal-assets'], true)) {
    throw new InvalidArgumentException('PORTAL_PREFIX must be a single, non-reserved URL segment.');
}

// Only a default landing redirect. Future public pages do not belong to this group.
Route::get('/', fn (Request $request) => redirect()->route('portal.login',
    $request->query('lang') === 'id' ? ['lang' => 'id'] : [],
))->name('home');

Route::prefix($portalPrefix)->name('portal.')->group(function (): void {
    Route::get('/login', ShowPortal::class)->name('login');

    if (RequireRecoveryContext::enabled()) {
        Route::middleware(RequireRecoveryContext::class)->name('recovery.')->group(function (): void {
            Route::get('/forgot-password', ShowPortal::class)->name('request');
            Route::get('/reset-password', ShowPortal::class)->name('reset');
        });
    }

    if (RequireInvitationContext::enabled()) {
        Route::get('/accept-invitation', ShowPortal::class)
            ->middleware(RequireInvitationContext::class)
            ->name('accept-invitation');
    }

    Route::middleware(['auth:web', 'can:access-admin'])->group(function (): void {
        Route::get('/dashboard', ShowPortal::class)->name('dashboard');
        Route::get('/diagnostics', ShowPortal::class)->name('diagnostics');
        Route::get('/settings', ShowPortal::class)->name('settings');
        Route::get('/users', ShowPortal::class)->name('users');
    });
});
