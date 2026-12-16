<?php

use App\Http\Controllers\Api\V1\Activity\ListActivity;
use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Controllers\Api\V1\Portal\PortalSettingsController;
use App\Http\Controllers\Api\V1\Access\ReadAccessCatalog;
use App\Http\Controllers\Api\V1\System\ReadDiagnostics;
use App\Http\Controllers\Api\V1\Activity\RecordPortalVisit;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Route;

Route::get('/access-catalog', ReadAccessCatalog::class)
    ->can(PermissionCatalog::READ_ACCESS_CATALOG)
    ->name('access-catalog');

Route::get('/settings', [PortalSettingsController::class, 'show'])->name('settings.show');
Route::patch('/settings', [PortalSettingsController::class, 'update'])
    ->middleware([RequireXsrfToken::class, 'throttle:6,1,portal-settings:'])->name('settings.update');

Route::get('/diagnostics', ReadDiagnostics::class)
    ->can(PermissionCatalog::READ_DIAGNOSTICS)
    ->name('diagnostics.show');

Route::get('/activity', ListActivity::class)
    ->can(PermissionCatalog::READ_ACTIVITY)
    ->name('activity.index');

Route::post('/activity/visits', RecordPortalVisit::class)
    ->middleware([RequireXsrfToken::class, 'throttle:24,1,portal-activity-visits:'])
    ->name('activity.visits.store');

Route::get('/audit-trail', ListAuditTrail::class)
    ->can(PermissionCatalog::READ_AUDIT_TRAIL)
    ->name('audit-trail.index');
