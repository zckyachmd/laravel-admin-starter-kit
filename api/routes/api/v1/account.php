<?php

use App\Http\Controllers\Api\V1\Account\AccountAvatarController;
use App\Http\Controllers\Api\V1\Account\AccountEmailController;
use App\Http\Controllers\Api\V1\Account\ChangeAccountPassword;
use App\Http\Controllers\Api\V1\Account\ListAccountSessions;
use App\Http\Controllers\Api\V1\Account\PasskeysController;
use App\Http\Controllers\Api\V1\Account\ReadAccountPreferences;
use App\Http\Controllers\Api\V1\Account\RevokeAccountSession;
use App\Http\Controllers\Api\V1\Account\RotateTotpRecoveryCodes;
use App\Http\Controllers\Api\V1\Account\SignInFactorRecoveryController;
use App\Http\Controllers\Api\V1\Account\TotpEnrollmentController;
use App\Http\Controllers\Api\V1\Account\UpdateAccountPreferences;
use App\Http\Controllers\Api\V1\Account\UpdateAccountProfile;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\TotpContext;
use Illuminate\Support\Facades\Route;

if (TotpContext::enrollmentRoutesConfigured()) {
    Route::delete('/totp', [TotpEnrollmentController::class, 'disable'])
        ->middleware([RequireXsrfToken::class, 'throttle:5,1,totp-disable:'])
        ->block(10, 5)
        ->name('totp.disable');

    Route::prefix('totp-enrollment')->name('totp.')
        ->middleware([RequireXsrfToken::class, 'throttle:8,1,totp-enrollment:'])
        ->group(function (): void {
            Route::post('/', [TotpEnrollmentController::class, 'store'])->block(10, 5)->name('start');
            Route::post('/verify', [TotpEnrollmentController::class, 'verify'])->block(10, 5)->name('verify');
            Route::post('/confirm', [TotpEnrollmentController::class, 'confirm'])->block(10, 5)->name('confirm');
            Route::delete('/', [TotpEnrollmentController::class, 'destroy'])->block(10, 5)->name('cancel');
        });

    Route::post('/totp-recovery-codes', RotateTotpRecoveryCodes::class)
        ->middleware([RequireXsrfToken::class, 'throttle:5,1,totp-recovery-rotate:'])
        ->block(10, 5)
        ->name('totp.rotate');
}

if (PasskeyContext::enabled()) {
    Route::get('/passkeys', [PasskeysController::class, 'index'])->name('passkeys.index');
    Route::prefix('passkeys')->name('passkeys.')
        ->middleware([RequireXsrfToken::class, 'throttle:12,1,passkey-account:'])
        ->group(function (): void {
            Route::post('/enrollment-options', [PasskeysController::class, 'enrollmentOptions'])->block(10, 5)->name('enroll.options');
            Route::post('/', [PasskeysController::class, 'enroll'])->block(10, 5)->name('enroll');
            Route::post('/verification-options', [PasskeysController::class, 'verificationOptions'])->block(10, 5)->name('verify.options');
            Route::post('/verify', [PasskeysController::class, 'verify'])->block(10, 5)->name('verify');
            Route::delete('/{key}', [PasskeysController::class, 'destroy'])->where('key', '[1-9][0-9]*')->block(10, 5)->name('remove');
        });
}

Route::get('/factor-recovery', [SignInFactorRecoveryController::class, 'index'])
    ->middleware('throttle:20,1,owner-factor-recovery-read:')->name('factor-recovery.index');
Route::prefix('/factor-recovery/{approval}')->where(['approval' => '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'])
    ->name('factor-recovery.')->controller(SignInFactorRecoveryController::class)
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:5,1,owner-factor-recovery:'])
    ->group(function (): void {
        Route::post('/approve-totp', 'approveTotp')->block(10, 5)->name('approve-totp');
        Route::post('/passkey-options', 'passkeyOptions')->block(10, 5)->name('passkey-options');
        Route::post('/approve-passkey', 'approvePasskey')->block(10, 5)->name('approve-passkey');
    });

Route::patch('/profile', UpdateAccountProfile::class)
    ->middleware('throttle:5,1,account-profile:')
    ->name('profile.update');

Route::get('/preferences', ReadAccountPreferences::class)->name('preferences.show');

Route::put('/preferences', UpdateAccountPreferences::class)
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,account-preferences:'])
    ->name('preferences.update');

Route::put('/password', ChangeAccountPassword::class)
    ->middleware('throttle:5,1,account-password:')
    ->name('password.update');

Route::get('/sessions', ListAccountSessions::class)->name('sessions.index');

Route::post('/sessions/revoke', RevokeAccountSession::class)
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,account-session-revoke:'])
    ->name('sessions.revoke');

Route::get('/avatar', [AccountAvatarController::class, 'show'])->name('avatar.show');

Route::middleware([RequireXsrfToken::class, 'throttle:8,1,account-avatar:'])->group(function (): void {
    Route::post('/avatar', [AccountAvatarController::class, 'store'])->name('avatar.store');
    Route::delete('/avatar', [AccountAvatarController::class, 'destroy'])->name('avatar.destroy');
});

Route::prefix('email')->name('email.')->group(function (): void {
    Route::get('/', [AccountEmailController::class, 'show'])->name('show');
    Route::middleware([RequireXsrfToken::class, 'throttle:6,1,account-email:'])->group(function (): void {
        Route::post('/request', [AccountEmailController::class, 'request'])->block(10, 5)->name('request');
        Route::post('/resend', [AccountEmailController::class, 'resend'])->block(10, 5)->name('resend');
        Route::post('/confirm', [AccountEmailController::class, 'confirm'])->block(10, 5)->name('confirm');
    });
});
