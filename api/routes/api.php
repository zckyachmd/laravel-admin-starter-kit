<?php

use App\Auth\PasskeyContext;
use App\Auth\PasskeySignInContext;
use App\Auth\TotpContext;
use App\Http\Controllers\Account\ChangeAccountPassword;
use App\Http\Controllers\Account\ListAccountSessions;
use App\Http\Controllers\Account\PasskeysController;
use App\Http\Controllers\Account\ReadAccountPreferences;
use App\Http\Controllers\Account\RevokeAccountSession;
use App\Http\Controllers\Account\RotateTotpRecoveryCodes;
use App\Http\Controllers\Account\TotpEnrollmentController;
use App\Http\Controllers\Account\UpdateAccountPreferences;
use App\Http\Controllers\Account\UpdateAccountProfile;
use App\Http\Controllers\Auth\AcceptMemberInvitation;
use App\Http\Controllers\Auth\CompleteTotp;
use App\Http\Controllers\Auth\IssueCsrfCookie;
use App\Http\Controllers\Auth\PasskeySignInController;
use App\Http\Controllers\Auth\ReadSession;
use App\Http\Controllers\Auth\RedeemTotpRecoveryCode;
use App\Http\Controllers\Auth\RequestPasswordReset;
use App\Http\Controllers\Auth\ResetPassword;
use App\Http\Controllers\Portal\Access\ReadAccessCatalog;
use App\Http\Controllers\Portal\Activity\ListPortalActivity;
use App\Http\Controllers\Portal\System\ReadDiagnostics;
use App\Http\Controllers\Portal\Users\ApplyPortalUserImport;
use App\Http\Controllers\Portal\Users\ExportPortalUsers;
use App\Http\Controllers\Portal\Users\IssueMemberInvitation;
use App\Http\Controllers\Portal\Users\ListPortalUserImportHistory;
use App\Http\Controllers\Portal\Users\ListPortalUsers;
use App\Http\Controllers\Portal\Users\ListPortalUserStatusHistory;
use App\Http\Controllers\Portal\Users\PreviewPortalUserImport;
use App\Http\Controllers\Portal\Users\UpdatePortalUserStatus;
use App\Http\Controllers\System\HealthCheck;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\PrepareLoginRequest;
use App\Http\Middleware\RememberPendingTotp;
use App\Http\Middleware\RequireInvitationContext;
use App\Http\Middleware\RequireRecoveryContext;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Http\Controllers\AuthenticatedSessionController;

Route::get('/v1/health', HealthCheck::class)->name('api.v1.health');

// Session API uses Laravel cookies, sessions and CSRF. Health is stateless.
Route::prefix('v1')->name('api.v1.')->middleware(['web', ApplySessionApiPolicy::class])->group(function (): void {
    Route::prefix('auth')->name('auth.')->group(function (): void {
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
        Route::get('/session', ReadSession::class)->middleware(['auth:web', 'can:access-admin'])->name('session');

        if (RequireRecoveryContext::enabled()) {
            Route::middleware([RequireRecoveryContext::class, RequireXsrfToken::class, 'throttle:local-recovery'])
                ->name('recovery.')
                ->group(function (): void {
                    Route::post('/forgot-password', RequestPasswordReset::class)->name('request');
                    Route::post('/reset-password', ResetPassword::class)->name('reset');
                });
        }

        if (RequireInvitationContext::enabled()) {
            Route::post('/accept-invitation', AcceptMemberInvitation::class)
                ->middleware([RequireInvitationContext::class, RequireXsrfToken::class, 'throttle:8,1,member-invitations-accept:'])
                ->name('invitations.accept');
        }
    });

    Route::name('portal.')->middleware(['auth:web', 'can:access-admin'])->group(function (): void {
        Route::get('/access-catalog', ReadAccessCatalog::class)
            ->name('access-catalog');

        Route::get('/diagnostics', ReadDiagnostics::class)
            ->name('diagnostics.show');

        Route::get('/activity', ListPortalActivity::class)
            ->name('activity.index');

        Route::prefix('users')->name('users.')->group(function (): void {
            Route::get('/', ListPortalUsers::class)
                ->name('index');

            Route::get('/export', ExportPortalUsers::class)
                ->name('export');

            Route::post('/import/preview', PreviewPortalUserImport::class)
                ->middleware([RequireXsrfToken::class])
                ->name('import.preview');

            Route::post('/import/apply', ApplyPortalUserImport::class)
                ->middleware([RequireXsrfToken::class, 'throttle:5,1,portal-user-import:'])
                ->name('import.apply');

            Route::get('/import/history', ListPortalUserImportHistory::class)
                ->name('import.history');

            Route::get('/status-history', ListPortalUserStatusHistory::class)
                ->name('status-history.index');

            if (RequireInvitationContext::enabled()) {
                Route::post('/{user}/invitation', IssueMemberInvitation::class)
                    ->where('user', '[1-9][0-9]*')
                    ->middleware([RequireInvitationContext::class, RequireXsrfToken::class, 'throttle:8,1,member-invitations-issue:'])
                    ->name('invitations.issue');
            }

            Route::patch('/{user}/status', UpdatePortalUserStatus::class)
                ->where('user', '[1-9][0-9]*')
                ->middleware([RequireXsrfToken::class, 'throttle:5,1,portal-user-status:'])
                ->name('status.update');
        });
    });

    Route::prefix('account')->name('account.')
        ->middleware(['auth:web', 'can:access-admin'])
        ->group(function (): void {
            if (TotpContext::enrollmentRoutesConfigured()) {
                Route::prefix('totp-enrollment')->name('totp.')
                    ->middleware([RequireXsrfToken::class, 'throttle:8,1,totp-enrollment:'])
                    ->group(function (): void {
                        Route::post('/', [TotpEnrollmentController::class, 'store'])->block(10, 5)->name('start');
                        Route::post('/confirm', [TotpEnrollmentController::class, 'confirm'])->block(10, 5)->name('confirm');
                        Route::delete('/', [TotpEnrollmentController::class, 'destroy'])->block(10, 5)->name('cancel');
                    });
            }

            if (TotpContext::backupCodeRoutesConfigured()) {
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
        });
});
