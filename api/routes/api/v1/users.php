<?php

use App\Http\Controllers\Api\V1\Access\RoleAssignmentsController;
use App\Http\Controllers\Api\V1\Users\ApplyPortalUserImport;
use App\Http\Controllers\Api\V1\Users\ExportPortalUsers;
use App\Http\Controllers\Api\V1\Users\IssueMemberInvitation;
use App\Http\Controllers\Api\V1\Users\ListPortalUserImportHistory;
use App\Http\Controllers\Api\V1\Users\ListPortalUsers;
use App\Http\Controllers\Api\V1\Users\ListPortalUserStatusHistory;
use App\Http\Controllers\Api\V1\Users\PreviewPortalUserImport;
use App\Http\Controllers\Api\V1\Users\UpdatePortalUserStatus;
use App\Http\Middleware\RequireInvitationContext;
use App\Http\Middleware\RequireXsrfToken;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Route;

Route::get('/', ListPortalUsers::class)
    ->can(PermissionCatalog::READ_USERS)
    ->name('index');

Route::get('/export', ExportPortalUsers::class)
    ->can(PermissionCatalog::EXPORT_USERS)
    ->name('export');

Route::post('/import/preview', PreviewPortalUserImport::class)
    ->middleware([RequireXsrfToken::class])
    ->can(PermissionCatalog::IMPORT_USERS)
    ->name('import.preview');

Route::post('/import/apply', ApplyPortalUserImport::class)
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,portal-user-import:'])
    ->can(PermissionCatalog::IMPORT_USERS)
    ->name('import.apply');

Route::get('/import/history', ListPortalUserImportHistory::class)
    ->can(PermissionCatalog::IMPORT_USERS)
    ->name('import.history');

Route::get('/status-history', ListPortalUserStatusHistory::class)
    ->can(PermissionCatalog::READ_USERS)
    ->name('status-history.index');

if (RequireInvitationContext::enabled()) {
    Route::post('/{user}/invitation', IssueMemberInvitation::class)
        ->where('user', '[1-9][0-9]*')
        ->middleware([RequireInvitationContext::class, RequireXsrfToken::class, 'throttle:8,1,member-invitations-issue:'])
        ->can(PermissionCatalog::INVITE_MEMBER)
        ->name('invitations.issue');
}

Route::patch('/{user}/status', UpdatePortalUserStatus::class)
    ->where('user', '[1-9][0-9]*')
    ->middleware([RequireXsrfToken::class, 'throttle:5,1,portal-user-status:'])
    ->can(PermissionCatalog::CHANGE_MEMBER_STATUS)
    ->name('status.update');

if (config('auth.access.role_assignments_allowed') === true) {
    Route::get('/{user}/custom-roles', [RoleAssignmentsController::class, 'index'])
        ->where('user', '[1-9][0-9]*')->can(PermissionCatalog::READ_USERS)->name('custom-roles.index');
    Route::match(['put', 'delete'], '/{user}/custom-roles/{role}', [RoleAssignmentsController::class, 'update'])
        ->where(['user' => '[1-9][0-9]*', 'role' => '[1-9][0-9]*'])
        ->can(PermissionCatalog::READ_USERS)
        ->middleware([RequireXsrfToken::class, 'throttle:6,1,portal-role-assignments:'])
        ->name('custom-roles.update');
}
