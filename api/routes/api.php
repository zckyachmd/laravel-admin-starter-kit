<?php

use App\Http\Controllers\Api\ApiDocumentation;
use App\Http\Controllers\Api\V1\Access\UserAccessRequestsController;
use App\Http\Controllers\Api\V1\Auth\ReadAuthCapabilities;
use App\Http\Controllers\Api\V1\System\HealthCheck;
use App\Http\Controllers\Api\V1\System\ReportClientError;
use App\Http\Controllers\Api\V1\Teams\ListTeams;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use App\Http\Middleware\ResolveTeamContext;
use App\Platform\Auth\Access\AccessRequestReview;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Support\PublicIds;
use Illuminate\Support\Facades\Route;

Route::prefix('docs')->name('api.docs.')->controller(ApiDocumentation::class)->group(function (): void {
    Route::get('/', 'show')->name('show');
    Route::get('/openapi.yaml', 'spec')->name('spec');
    Route::get('/scalar.js', 'script')->name('script');
});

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

        Route::prefix('notifications')->name('notifications.')
            ->group(__DIR__.'/api/v1/notifications.php');
        Route::prefix('access-requests')->name('access-requests.')->middleware('can:'.AccessRequestReview::CAPABILITY)
            ->group(__DIR__.'/api/v1/user-access-requests.php');

        if (config('auth.access.role_definitions_allowed') === true) {
            Route::prefix('access')->name('access.')->group(__DIR__.'/api/v1/access.php');
        }

        Route::prefix('users')->name('users.')->group(__DIR__.'/api/v1/users.php');
    });

    if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true) {
        Route::get('/teams', ListTeams::class)->middleware('auth:web')->name('teams.index');
        Route::post('/teams', [ListTeams::class, 'store'])
            ->middleware(['auth:web', RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,team-create:'])->name('teams.store');
        Route::prefix('teams/{team}')->name('teams.')->where(['team' => PublicIds::PATTERN])
            ->middleware(['auth:web', ResolveTeamContext::class])->group(__DIR__.'/api/v1/team-workspace.php');
    }

    if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true
        && config('auth.access.team_member_admission_allowed') === true) {
        Route::group([], __DIR__.'/api/v1/team-admission.php');
    }

    if (config('permission.teams') === true && config('auth.access.team_requests_allowed') === true) {
        Route::prefix('teams/{team}/access-requests')->name('teams.access-requests.')
            ->where(['team' => PublicIds::PATTERN])->middleware(['auth:web', ResolveTeamContext::class])
            ->group(function (): void {
                Route::group([], __DIR__.'/api/v1/user-access-requests.php');
                Route::post('/{accessRequest}/decision', [UserAccessRequestsController::class, 'decide'])
                    ->where('accessRequest', '[1-9][0-9]{0,17}')
                    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,team-access-decision:'])->name('decision');
            });
    }

    Route::prefix('push')->name('portal.push.')->middleware(['auth:web', 'can:subscribe-own-device'])
        ->group(__DIR__.'/api/v1/web-push.php');

    Route::prefix('account')->name('account.')
        ->middleware(['auth:web', 'can:'.PermissionCatalog::MANAGE_OWN_ACCOUNT])
        ->group(__DIR__.'/api/v1/account.php');
});
