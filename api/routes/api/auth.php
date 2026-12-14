<?php

use App\Http\Controllers\Auth\IssueCsrfCookie;
use App\Http\Controllers\Auth\ReadSession;
use App\Http\Middleware\PrepareBrowserLogin;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;

Route::prefix('auth')->name('auth.')->group(function (): void {
    Route::get('/csrf', IssueCsrfCookie::class)->name('csrf');
    Route::post('/login', [AuthenticatedSessionController::class, 'store'])
        ->middleware(PrepareBrowserLogin::class)
        ->name('login');
    Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->middleware('auth:web')->name('logout');
    Route::get('/session', ReadSession::class)->middleware(['auth:web', 'can:access-admin'])->name('session');
});
