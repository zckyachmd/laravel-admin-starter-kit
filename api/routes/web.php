<?php

use App\Http\Controllers\Web\ServeAdminShell;
use Illuminate\Support\Facades\Route;

Route::get('/', ServeAdminShell::class)->name('login');
Route::middleware(['auth:web', 'can:access-admin'])->group(function (): void {
    Route::get('/dashboard', ServeAdminShell::class)->name('dashboard');
    Route::get('/admin/diagnostics', ServeAdminShell::class)->name('admin.diagnostics');
    Route::get('/admin/users', ServeAdminShell::class)->name('admin.users');
});
