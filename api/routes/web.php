<?php

use App\Http\Controllers\Web\ServeAdminShell;
use Illuminate\Support\Facades\Route;

Route::get('/', ServeAdminShell::class)->name('login');
$portalPrefix = config()->string('portal.prefix');
if (! preg_match('/\A[a-z][a-z0-9-]*\z/', $portalPrefix)
    || in_array($portalPrefix, ['api', 'up', 'dashboard', 'admin-assets'], true)) {
    throw new InvalidArgumentException('PORTAL_PREFIX must be a single, non-reserved URL segment.');
}

Route::middleware(['auth:web', 'can:access-admin'])->group(function () use ($portalPrefix): void {
    Route::get('/dashboard', ServeAdminShell::class)->name('dashboard');
    Route::prefix($portalPrefix)->name('admin.')->group(function (): void {
        Route::get('/diagnostics', ServeAdminShell::class)->name('diagnostics');
        Route::get('/users', ServeAdminShell::class)->name('users');
    });
});
