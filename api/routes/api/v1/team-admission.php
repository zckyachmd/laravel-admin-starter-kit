<?php

use App\Http\Controllers\Api\V1\Teams\TeamAdmissionController;
use App\Http\Middleware\RequireTeamInvitations;
use App\Http\Middleware\RequireXsrfToken;
use App\Support\PublicIds;
use Illuminate\Support\Facades\Route;

Route::post('/team-administration/{team}/invitations', [TeamAdmissionController::class, 'inviteFromInstance'])
    ->where('team', PublicIds::PATTERN)
    ->middleware(['auth:web', 'can:access-admin', RequireXsrfToken::class, RequireTeamInvitations::class, 'throttle:6,1,team-invitation-issue:'])
    ->name('team-administration.invitations.store');

Route::prefix('auth/team-invitations')->name('auth.team-invitations.')
    ->middleware(['auth:web', RequireXsrfToken::class, RequireTeamInvitations::class, 'throttle:12,1,team-invitation-proof:'])
    ->group(function (): void {
        Route::post('/context', [TeamAdmissionController::class, 'context'])->name('context');
        Route::post('/accept', [TeamAdmissionController::class, 'accept'])->name('accept');
        Route::post('/decline', [TeamAdmissionController::class, 'decline'])->name('decline');
    });
