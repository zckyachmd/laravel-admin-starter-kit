<?php

use App\Http\Controllers\Api\V1\WebPush\WebPushSubscriptionsController;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;

Route::get('/config', [WebPushSubscriptionsController::class, 'config'])->name('config');
Route::middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:12,1,portal-push:'])->group(function (): void {
    Route::post('/subscriptions', [WebPushSubscriptionsController::class, 'store'])->name('subscriptions.store');
    Route::delete('/subscriptions', [WebPushSubscriptionsController::class, 'destroy'])->name('subscriptions.destroy');
});
