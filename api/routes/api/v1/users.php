<?php

use App\Http\Controllers\Api\V1\Access\RoleAssignmentsController;
use App\Http\Controllers\Api\V1\Users\AuthorizePresenceBroadcast;
use App\Http\Controllers\Api\V1\Users\EndUserSessionsController;
use App\Http\Controllers\Api\V1\Users\ListUserHistory;
use App\Http\Controllers\Api\V1\Users\ListUsers;
use App\Http\Controllers\Api\V1\Users\ListUserStatusHistory;
use App\Http\Controllers\Api\V1\Users\ReadDirectoryPresence;
use App\Http\Controllers\Api\V1\Users\ReadUser;
use App\Http\Controllers\Api\V1\Users\UpdateUserStatus;
use App\Http\Controllers\Api\V1\Users\UserDirectoryExportsController;
use App\Http\Controllers\Api\V1\Users\UserSecurityRecoveryController;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Support\PublicIds;
use Illuminate\Support\Facades\Route;

Route::get('/', ListUsers::class)
    ->can(PermissionCatalog::READ_USERS)
    ->name('index');

Route::prefix('exports')->name('exports.')->can(PermissionCatalog::EXPORT_USERS)->controller(UserDirectoryExportsController::class)->group(function (): void {
    Route::post('/', 'store')->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,users-export:'])->name('store');
    Route::get('/{export}', 'show')->whereUuid('export')->name('show');
    Route::get('/{export}/download', 'download')->whereUuid('export')->name('download');
});

Route::get('/presence', ReadDirectoryPresence::class)
    ->can(PermissionCatalog::READ_USERS)
    ->middleware([RequireExpectedAccount::class, 'throttle:60,1,directory-presence-snapshot:'])
    ->name('presence.show');

Route::post('/presence/broadcast-auth', AuthorizePresenceBroadcast::class)
    ->can(PermissionCatalog::READ_USERS)
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:30,1,directory-presence-broadcast-auth:'])
    ->name('presence.broadcast-auth');

Route::get('/status-history', ListUserStatusHistory::class)
    ->can(PermissionCatalog::READ_USERS)
    ->name('status-history.index');

Route::get('/{user}', ReadUser::class)
    ->where('user', PublicIds::PATTERN)
    ->can(PermissionCatalog::READ_USERS)
    ->name('show');

Route::get('/{user}/history', ListUserHistory::class)
    ->where('user', PublicIds::PATTERN)
    ->can(PermissionCatalog::READ_USERS)
    ->name('history.index');

Route::patch('/{user}/status', UpdateUserStatus::class)
    ->where('user', PublicIds::PATTERN)
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:5,1,portal-user-status:'])
    ->can(PermissionCatalog::CHANGE_MEMBER_STATUS)
    ->name('status.update');

Route::post('/{user}/sessions/end-all', EndUserSessionsController::class)
    ->where('user', PublicIds::PATTERN)
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:5,1,portal-user-end-sessions:'])
    ->can(PermissionCatalog::END_USER_SESSIONS)
    ->name('sessions.end-all');

Route::get('/{user}/security-recovery', [UserSecurityRecoveryController::class, 'show'])
    ->where('user', PublicIds::PATTERN)
    ->name('security-recovery.show');
Route::post('/{user}/security-recovery/resend-verification', [UserSecurityRecoveryController::class, 'resend'])
    ->where('user', PublicIds::PATTERN)
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,user-email-verification:'])
    ->can(PermissionCatalog::RESEND_USER_VERIFICATION)
    ->name('security-recovery.resend');

Route::get('/{user}/security-recovery/requests/{approval}/{factor}', [UserSecurityRecoveryController::class, 'status'])
    ->where('user', PublicIds::PATTERN)->whereUuid('approval')->whereIn('factor', ['passkeys', 'totp'])
    ->middleware([RequireExpectedAccount::class, 'throttle:5,1,user-factor-status:'])
    ->can(PermissionCatalog::RECOVER_USER_SIGN_IN)
    ->name('security-recovery.status');

Route::prefix('/{user}/security-recovery')->name('security-recovery.')
    ->where(['user' => PublicIds::PATTERN])
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class])
    ->can(PermissionCatalog::RECOVER_USER_SIGN_IN)
    ->controller(UserSecurityRecoveryController::class)->group(function (): void {
        Route::post('/requests', 'start')->middleware('throttle:5,1,user-factor-requests:')->name('request');
        Route::post('/disable-passkeys', 'disablePasskeys')->middleware('throttle:5,1,user-factor-recovery:')->name('disable-passkeys');
        Route::post('/disable-totp', 'disableTotp')->middleware('throttle:5,1,user-factor-recovery:')->name('disable-totp');
    });

if (config('auth.access.role_assignments_allowed') === true) {
    Route::get('/{user}/custom-roles', [RoleAssignmentsController::class, 'index'])
        ->where('user', PublicIds::PATTERN)->can(PermissionCatalog::READ_USERS)->name('custom-roles.index');
    Route::match(['put', 'delete'], '/{user}/custom-roles/{role}', [RoleAssignmentsController::class, 'update'])
        ->where(['user' => PublicIds::PATTERN, 'role' => '[1-9][0-9]*'])
        ->can(PermissionCatalog::READ_USERS)
        ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,portal-role-assignments:'])
        ->name('custom-roles.update');
}
