<?php

use App\Http\Controllers\Api\V1\Access\PortalAccessRequestsController;
use App\Http\Controllers\Api\V1\Auth\ReadAuthCapabilities;
use App\Http\Controllers\Api\V1\Notifications\AuthorizeInboxBroadcast;
use App\Http\Controllers\Api\V1\Notifications\NotificationsController;
use App\Http\Controllers\Api\V1\System\HealthCheck;
use App\Http\Controllers\Api\V1\System\ReportClientError;
use App\Http\Controllers\Api\V1\Teams\TeamAdmissionController;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\RequireXsrfToken;
use App\Http\Middleware\ResolveTeamContext;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Route;

Route::get('/v1/health', HealthCheck::class)->name('api.v1.health');

// Public UI capabilities are request-aware but must not start or validate a session.
Route::get('/v1/auth/capabilities', ReadAuthCapabilities::class)
    ->middleware(ApplySessionApiPolicy::class)->name('api.v1.auth.capabilities');

// Session API uses Laravel cookies, sessions and CSRF. Health is stateless.
Route::prefix('v1')->name('api.v1.')->middleware(['web', ApplySessionApiPolicy::class])->group(function (): void {
    Route::prefix('auth')->name('auth.')->group(__DIR__.'/api/v1/auth.php');

    Route::name('portal.')->middleware(['auth:web', 'can:access-admin'])->group(function (): void {
        Route::group([], __DIR__.'/api/v1/portal.php');
        Route::post('/client-errors', ReportClientError::class)
            ->middleware([RequireXsrfToken::class, 'throttle:10,1,portal-client-errors:'])
            ->name('client-errors.store');

        Route::middleware('can:'.PermissionCatalog::CHANGE_MEMBER_STATUS)->group(function (): void {
            Route::post('/notifications/broadcast-auth', AuthorizeInboxBroadcast::class)
                ->middleware([RequireXsrfToken::class, 'throttle:30,1,portal-inbox-broadcast-auth:'])
                ->name('notifications.broadcast-auth');
            Route::get('/notifications', [NotificationsController::class, 'index'])->name('notifications.index');
            Route::patch('/notifications/{notification}/read', [NotificationsController::class, 'read'])
                ->whereUuid('notification')->middleware([RequireXsrfToken::class, 'throttle:60,1,portal-notifications:'])
                ->name('notifications.read');

            Route::get('/access-requests', [PortalAccessRequestsController::class, 'index'])->name('access-requests.index');
            Route::post('/access-requests/{accessRequest}/resolve', [PortalAccessRequestsController::class, 'resolve'])
                ->where('accessRequest', '[1-9][0-9]{0,17}')
                ->middleware([RequireXsrfToken::class, 'throttle:20,1,portal-access-resolve:'])->name('access-requests.resolve');
        });

        if (config('auth.access.role_definitions_allowed') === true) {
            Route::prefix('access')->name('access.')->group(__DIR__.'/api/v1/access.php');
        }

        Route::prefix('users')->name('users.')->group(__DIR__.'/api/v1/users.php');
    });

    if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true) {
        Route::prefix('teams/{team}')->name('teams.')->where(['team' => '[1-9][0-9]{0,17}'])
            ->middleware(['auth:web', ResolveTeamContext::class])->group(__DIR__.'/api/v1/team-workspace.php');
    }

    if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true
        && config('auth.access.team_member_admission_allowed') === true) {
        Route::post('/team-administration/{team}/invitations', [TeamAdmissionController::class, 'inviteFromInstance'])
            ->where('team', '[1-9][0-9]{0,17}')->middleware(['auth:web', 'can:access-admin', RequireXsrfToken::class, 'throttle:6,1,team-invitation-issue:'])
            ->name('team-administration.invitations.store');
        Route::prefix('auth/team-invitations')->name('auth.team-invitations.')
            ->middleware(['auth:web', RequireXsrfToken::class, 'throttle:12,1,team-invitation-proof:'])
            ->group(function (): void {
                Route::post('/context', [TeamAdmissionController::class, 'context'])->name('context');
                Route::post('/accept', [TeamAdmissionController::class, 'accept'])->name('accept');
                Route::post('/decline', [TeamAdmissionController::class, 'decline'])->name('decline');
            });
    }

    if (config('permission.teams') === true && config('auth.access.team_requests_allowed') === true) {
        Route::prefix('teams/{team}/access-requests')->name('teams.access-requests.')
            ->where(['team' => '[1-9][0-9]{0,17}'])->middleware(['auth:web', ResolveTeamContext::class])
            ->group(function (): void {
                Route::get('/', [PortalAccessRequestsController::class, 'index'])->name('index');
                Route::post('/{accessRequest}/resolve', [PortalAccessRequestsController::class, 'resolve'])
                    ->where('accessRequest', '[1-9][0-9]{0,17}')
                    ->middleware([RequireXsrfToken::class, 'throttle:20,1,portal-access-resolve:'])->name('resolve');
            });
    }

    Route::prefix('push')->name('portal.push.')->middleware(['auth:web', 'can:subscribe-own-device'])
        ->group(__DIR__.'/api/v1/push.php');

    Route::prefix('account')->name('account.')
        ->middleware(['auth:web', 'can:'.PermissionCatalog::MANAGE_OWN_ACCOUNT])
        ->group(__DIR__.'/api/v1/account.php');
});
