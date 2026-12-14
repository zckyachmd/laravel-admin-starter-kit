<?php

use App\Http\Controllers\Account\ChangeAccountPassword;
use App\Http\Controllers\Account\ListAccountSessions;
use App\Http\Controllers\Account\ReadAccountPreferences;
use App\Http\Controllers\Account\RevokeAccountSession;
use App\Http\Controllers\Account\UpdateAccountPreferences;
use App\Http\Controllers\Account\UpdateAccountProfile;
use App\Http\Controllers\Admin\Access\ReadAccessCatalog;
use App\Http\Controllers\Admin\Activity\ListAdminActivity;
use App\Http\Controllers\Admin\System\ReadDiagnostics;
use App\Http\Controllers\Admin\Users\ApplyAdminUserImport;
use App\Http\Controllers\Admin\Users\ExportAdminUsers;
use App\Http\Controllers\Admin\Users\ListAdminUserImportHistory;
use App\Http\Controllers\Admin\Users\ListAdminUsers;
use App\Http\Controllers\Admin\Users\ListAdminUserStatusHistory;
use App\Http\Controllers\Admin\Users\PreviewAdminUserImport;
use App\Http\Controllers\Admin\Users\UpdateAdminUserStatus;
use App\Http\Controllers\System\HealthCheck;
use App\Http\Middleware\BrowserApiResponse;
use App\Http\Middleware\RequireBrowserCsrfToken;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->name('api.v1.')->group(function (): void {
    Route::get('/health', HealthCheck::class)->name('health');

    // First-party browser API: use Laravel's encrypted cookies, session and CSRF.
    // Leave the health route and future stateless APIs outside this group.
    Route::middleware(['web', BrowserApiResponse::class])->group(function (): void {
        require __DIR__.'/api/auth.php';

        Route::get('/admin/access-catalog', ReadAccessCatalog::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.access-catalog');

        Route::get('/admin/diagnostics', ReadDiagnostics::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.diagnostics.show');

        Route::get('/admin/activity', ListAdminActivity::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.activity.index');

        Route::get('/admin/users', ListAdminUsers::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.users.index');

        Route::get('/admin/users/export', ExportAdminUsers::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.users.export');

        Route::post('/admin/users/import/preview', PreviewAdminUserImport::class)
            ->middleware(['auth:web', 'can:access-admin', RequireBrowserCsrfToken::class])
            ->name('admin.users.import.preview');

        Route::post('/admin/users/import/apply', ApplyAdminUserImport::class)
            ->middleware(['auth:web', 'can:access-admin', RequireBrowserCsrfToken::class, 'throttle:5,1,admin-user-import:'])
            ->name('admin.users.import.apply');

        Route::get('/admin/users/import/history', ListAdminUserImportHistory::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.users.import.history');

        Route::get('/admin/users/status-history', ListAdminUserStatusHistory::class)
            ->middleware(['auth:web', 'can:access-admin'])
            ->name('admin.users.status-history.index');

        Route::patch('/admin/users/{user}/status', UpdateAdminUserStatus::class)
            ->where('user', '[1-9][0-9]*')
            ->middleware(['auth:web', 'can:access-admin', RequireBrowserCsrfToken::class, 'throttle:5,1,admin-user-status:'])
            ->name('admin.users.status.update');

        Route::prefix('account')->name('account.')
            ->middleware(['auth:web', 'can:access-admin'])
            ->group(function (): void {
                Route::patch('/profile', UpdateAccountProfile::class)
                    ->middleware('throttle:5,1,account-profile:')
                    ->name('profile.update');

                Route::get('/preferences', ReadAccountPreferences::class)->name('preferences.show');

                Route::put('/preferences', UpdateAccountPreferences::class)
                    ->middleware([RequireBrowserCsrfToken::class, 'throttle:5,1,account-preferences:'])
                    ->name('preferences.update');

                Route::put('/password', ChangeAccountPassword::class)
                    ->middleware('throttle:5,1,account-password:')
                    ->name('password.update');

                Route::get('/sessions', ListAccountSessions::class)->name('sessions.index');

                Route::post('/sessions/revoke', RevokeAccountSession::class)
                    ->middleware([RequireBrowserCsrfToken::class, 'throttle:5,1,account-session-revoke:'])
                    ->name('sessions.revoke');
            });
    });
});
