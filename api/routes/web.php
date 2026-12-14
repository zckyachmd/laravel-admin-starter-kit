<?php

use App\Http\Controllers\Client\ServeClientApp;
use Illuminate\Support\Facades\Route;

Route::get('/', ServeClientApp::class)->name('login');
$portalPrefix = config()->string('portal.prefix');
if (! preg_match('/\A[a-z][a-z0-9-]*\z/', $portalPrefix)
    || in_array($portalPrefix, ['api', 'up', 'dashboard', 'admin-assets'], true)) {
    throw new InvalidArgumentException('PORTAL_PREFIX must be a single, non-reserved URL segment.');
}

Route::middleware(['auth:web', 'can:access-admin'])->group(function () use ($portalPrefix): void {
    Route::get('/dashboard', ServeClientApp::class)->name('dashboard');
    Route::prefix($portalPrefix)->name('admin.')->group(function (): void {
        Route::get('/diagnostics', ServeClientApp::class)->name('diagnostics');
        Route::get('/users', ServeClientApp::class)->name('users');
    });
});
