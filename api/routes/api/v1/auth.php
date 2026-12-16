<?php

use App\Http\Controllers\Api\V1\Access\OwnAccessRequestController;
use App\Http\Controllers\Api\V1\Auth\AcceptMemberInvitation;
use App\Http\Controllers\Api\V1\Auth\CompleteTotp;
use App\Http\Controllers\Api\V1\Auth\IssueCsrfCookie;
use App\Http\Controllers\Api\V1\Auth\PasskeySignInController;
use App\Http\Controllers\Api\V1\Auth\ReadSession;
use App\Http\Controllers\Api\V1\Auth\RedeemTotpRecoveryCode;
use App\Http\Controllers\Api\V1\Auth\RequestPasswordReset;
use App\Http\Controllers\Api\V1\Auth\ResetPassword;
use App\Http\Controllers\Api\V1\Auth\SelectActiveTeam;
use App\Http\Middleware\PrepareLoginRequest;
use App\Http\Middleware\RememberPendingTotp;
use App\Http\Middleware\RequireInvitationContext;
use App\Http\Middleware\RequireRecoveryContext;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\InvitationAvailability;
use App\Platform\Auth\PasskeySignInContext;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Auth\TotpContext;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;

Route::get('/csrf', IssueCsrfCookie::class)->name('csrf');
if (PasskeySignInContext::enabled()) {
    Route::post('/passkey-sign-in-options', [PasskeySignInController::class, 'options'])
        ->middleware([RequireXsrfToken::class, 'throttle:8,1,passkey-sign-in:'])->block(10, 5)->name('passkeys.options');
    Route::post('/passkey-sign-in', [PasskeySignInController::class, 'store'])
        ->middleware([RequireXsrfToken::class, 'throttle:8,1,passkey-sign-in:'])->block(10, 5)->name('passkeys.sign-in');
}
Route::post('/login', [AuthenticatedSessionController::class, 'store'])
    ->middleware([PrepareLoginRequest::class, RememberPendingTotp::class])
    ->block(10, 5)
    ->name('login');
Route::post('/two-factor-challenge', CompleteTotp::class)
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,totp:'])
    ->block(10, 5)
    ->name('totp.complete');
if (TotpContext::backupCodeRoutesConfigured()) {
    Route::post('/two-factor-recovery', RedeemTotpRecoveryCode::class)
        ->middleware([RequireXsrfToken::class, 'throttle:5,1,totp-recovery:'])
        ->block(10, 5)
        ->name('totp.redeem');
}
Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->middleware('auth:web')->name('logout');
$teamWorkspace = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
Route::get('/session', ReadSession::class)
    ->middleware($teamWorkspace ? ['auth:web'] : ['auth:web', 'can:access-admin'])->name('session');
if ($teamWorkspace) {
    Route::put('/team', SelectActiveTeam::class)
        ->middleware(['auth:web', RequireXsrfToken::class, 'throttle:30,1,team-selection:'])
        ->block(10, 5)->name('team.select');
}
Route::middleware('auth:web')->group(function (): void {
    if (config('permission.teams') === true && config('auth.access.team_requests_allowed') === true) {
        Route::get('/access-request/teams', [OwnAccessRequestController::class, 'teams'])->name('access-request.teams');
    }
    Route::get('/access-request', [OwnAccessRequestController::class, 'show'])->name('access-request.show');
    Route::post('/access-request', [OwnAccessRequestController::class, 'store'])
        ->middleware([RequireXsrfToken::class, 'throttle:6,1,portal-access-request:'])->name('access-request.store');
});

if (RecoveryAvailability::enabled()) {
    Route::middleware([RequireRecoveryContext::class, RequireXsrfToken::class, 'throttle:local-recovery'])
        ->name('recovery.')
        ->group(function (): void {
            Route::post('/forgot-password', RequestPasswordReset::class)->name('request');
            Route::post('/reset-password', ResetPassword::class)->name('reset');
        });
}

if (InvitationAvailability::enabled()) {
    Route::post('/accept-invitation', AcceptMemberInvitation::class)
        ->middleware([RequireInvitationContext::class, RequireXsrfToken::class, 'throttle:8,1,member-invitations-accept:'])
        ->name('invitations.accept');
}
