<?php

use App\Http\Controllers\Web\FrontendController;
use Illuminate\Support\Facades\Route;

Route::get('/', FrontendController::class)->name('login');
$portalPrefix = config()->string('portal.prefix');
if (! preg_match('/\A[a-z][a-z0-9-]*\z/', $portalPrefix)
    || in_array($portalPrefix, ['api', 'up', 'dashboard', 'admin-assets'], true)) {
    throw new InvalidArgumentException('PORTAL_PREFIX must be a single, non-reserved URL segment.');
}

Route::middleware(['auth:web', 'can:access-admin'])->group(function () use ($portalPrefix): void {
    Route::get('/dashboard', FrontendController::class)->name('dashboard');
    Route::prefix($portalPrefix)->name('admin.')->group(function (): void {
        Route::get('/diagnostics', FrontendController::class)->name('diagnostics');
        Route::get('/users', FrontendController::class)->name('users');
    });
});
