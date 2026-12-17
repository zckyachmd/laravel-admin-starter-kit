<?php

use App\Http\Controllers\Api\V1\Access\OwnAccessRequestController;
use App\Http\Controllers\Api\V1\Auth\AuthorizeSessionBroadcast;
use App\Http\Controllers\Api\V1\Auth\CancelTotp;
use App\Http\Controllers\Api\V1\Auth\CompleteTotp;
use App\Http\Controllers\Api\V1\Auth\IssueCsrfCookie;
use App\Http\Controllers\Api\V1\Auth\PasskeySignInController;
use App\Http\Controllers\Api\V1\Auth\ReadSession;
use App\Http\Controllers\Api\V1\Auth\RedeemTotpRecoveryCode;
use App\Http\Controllers\Api\V1\Auth\RegisterAccount;
use App\Http\Controllers\Api\V1\Auth\RegistrationEmailController;
use App\Http\Controllers\Api\V1\Auth\RenewPresence;
use App\Http\Controllers\Api\V1\Auth\RequestPasswordReset;
use App\Http\Controllers\Api\V1\Auth\ResetPassword;
use App\Http\Controllers\Api\V1\Auth\SelectActiveTeam;
use App\Http\Middleware\PrepareLoginRequest;
use App\Http\Middleware\RememberPendingTotp;
use App\Http\Middleware\ReportPendingTotp;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireRecoveryContext;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\RecoveryAvailability;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;

Route::get('/csrf', IssueCsrfCookie::class)->name('csrf');
if (config('auth.registration_enabled') === true) {
    Route::post('/register', RegisterAccount::class)
        ->middleware([RequireXsrfToken::class, 'throttle:5,1,account-registration:'])->block(10, 5)->name('register');
}
Route::get('/registration-email', [RegistrationEmailController::class, 'status'])
    ->middleware(['auth:web', 'throttle:20,1,registration-status:'])->name('registration.status');
Route::post('/registration-email/confirm', [RegistrationEmailController::class, 'confirm'])
    ->middleware(['auth:web', RequireXsrfToken::class, 'throttle:5,1,registration-confirm:'])->block(10, 5)->name('registration.confirm');
Route::post('/registration-email/resend', [RegistrationEmailController::class, 'resend'])
    ->middleware(['auth:web', RequireXsrfToken::class, 'throttle:3,1,registration-resend:'])->block(10, 5)->name('registration.resend');
if (PasskeyContext::enabled()) {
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
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,totp:', 'throttle:auth-factor'])
    ->block(10, 5)
    ->name('totp.complete');
Route::post('/two-factor-challenge/cancel', CancelTotp::class)
    ->middleware([RequireXsrfToken::class, 'throttle:10,1,totp-cancel:'])
    ->block(10, 5)
    ->name('totp.cancel');
Route::post('/two-factor-recovery', RedeemTotpRecoveryCode::class)
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,totp-recovery:', 'throttle:auth-factor'])
    ->block(10, 5)
    ->name('totp.redeem');
Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])->middleware(['auth:web', RequireXsrfToken::class, RequireExpectedAccount::class])->block(10, 5)->name('logout');
$teamWorkspace = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
Route::get('/session', ReadSession::class)
    ->middleware([ReportPendingTotp::class, 'auth:web'])
    ->block(10, 5)->name('session');
Route::post('/session/broadcast-auth', AuthorizeSessionBroadcast::class)
    ->middleware(['auth:web', RequireXsrfToken::class, 'throttle:30,1,session-broadcast-auth:'])
    ->name('session.broadcast-auth');
Route::post('/presence', RenewPresence::class)
    ->middleware(['auth:web', RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:18,1,directory-presence:'])
    ->name('presence.renew');
if ($teamWorkspace) {
    Route::put('/team', SelectActiveTeam::class)
        ->middleware(['auth:web', RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:30,1,team-selection:'])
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
