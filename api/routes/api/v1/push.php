<?php

use App\Http\Controllers\Api\V1\Push\PushSubscriptionsController;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;

Route::get('/config', [PushSubscriptionsController::class, 'config'])->name('config');
Route::middleware([RequireXsrfToken::class, 'throttle:12,1,portal-push:'])->group(function (): void {
    Route::post('/subscriptions', [PushSubscriptionsController::class, 'store'])->name('subscriptions.store');
    Route::delete('/subscriptions', [PushSubscriptionsController::class, 'destroy'])->name('subscriptions.destroy');
});
