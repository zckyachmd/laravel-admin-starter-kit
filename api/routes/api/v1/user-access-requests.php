<?php

use App\Http\Controllers\Api\V1\Access\UserAccessRequestsController;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;

Route::get('/', [UserAccessRequestsController::class, 'index'])->name('index');
Route::post('/{accessRequest}/resolve', [UserAccessRequestsController::class, 'resolve'])
    ->where('accessRequest', '[1-9][0-9]{0,17}')
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:20,1,portal-access-resolve:'])->name('resolve');
