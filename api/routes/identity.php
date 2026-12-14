<?php

use App\Http\Middleware\IdentityResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;

Route::prefix('api/v1/identity')->name('api.v1.identity.')->middleware(IdentityResponse::class)->group(function (): void {
    Route::get('/csrf', fn () => response()->noContent())->name('csrf');
    Route::post('/login', [AuthenticatedSessionController::class, 'store'])->name('login');
    Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->middleware('auth:web')->name('logout');
    Route::get('/session', function (Request $request) {
        return response()->json(['data' => $request->user()->only(['id', 'name', 'email'])]);
    })->middleware(['auth:web', 'can:access-admin'])->name('session');
});
