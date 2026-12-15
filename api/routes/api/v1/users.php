<?php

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
use Illuminate\Support\Facades\Route;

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
