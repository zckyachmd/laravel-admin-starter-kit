<?php

use App\Http\Controllers\Api\V1\Notifications\AuthorizeInboxBroadcast;
use App\Http\Controllers\Api\V1\Notifications\NotificationsController;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;

Route::post('/broadcast-auth', AuthorizeInboxBroadcast::class)
    ->middleware([RequireXsrfToken::class, 'throttle:30,1,portal-inbox-broadcast-auth:'])
    ->name('broadcast-auth');
Route::get('/', [NotificationsController::class, 'index'])->name('index');
Route::patch('/{notification}/read', [NotificationsController::class, 'read'])
    ->whereUuid('notification')->middleware([RequireXsrfToken::class, 'throttle:60,1,portal-notifications:'])
    ->name('read');

Route::post('/presentation', [NotificationsController::class, 'presentForeground'])
    ->middleware([RequireXsrfToken::class, 'throttle:60,1,portal-notifications-presentation:'])
    ->name('presentation');
