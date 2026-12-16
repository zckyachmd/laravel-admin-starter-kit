<?php

use App\Http\Controllers\Api\V1\Activity\ListActivity;
use App\Http\Controllers\Api\V1\Activity\RecordPortalVisit;
use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Controllers\Api\V1\Notifications\AuthorizeInboxBroadcast;
use App\Http\Controllers\Api\V1\Notifications\NotificationsController;
use App\Http\Controllers\Api\V1\Teams\TeamAdmissionController;
use App\Http\Controllers\Api\V1\Users\ExportTeamUsers;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;

Route::group([], __DIR__.'/team-access.php');
Route::get('/users/export', ExportTeamUsers::class)->name('users.export');

if (config('auth.access.team_member_admission_allowed') === true) {
    Route::post('/users/invitations', [TeamAdmissionController::class, 'invite'])
        ->middleware([RequireXsrfToken::class, 'throttle:6,1,team-invitation-issue:'])->name('users.invitations.store');
    Route::put('/users/{user}', [TeamAdmissionController::class, 'add'])
        ->where('user', '[1-9][0-9]{0,17}')->middleware([RequireXsrfToken::class, 'throttle:6,1,team-member-add:'])->name('users.store');
}

Route::get('/activity', ListActivity::class)->name('activity.index');
Route::post('/activity/visits', RecordPortalVisit::class)
    ->middleware([RequireXsrfToken::class, 'throttle:24,1,team-activity-visits:'])
    ->name('activity.visits.store');
Route::get('/audit-trail', ListAuditTrail::class)->name('audit-trail.index');

Route::get('/notifications', [NotificationsController::class, 'index'])->name('notifications.index');
Route::patch('/notifications/{notification}/read', [NotificationsController::class, 'read'])
    ->whereUuid('notification')->middleware([RequireXsrfToken::class, 'throttle:60,1,team-notifications:'])
    ->name('notifications.read');
Route::post('/notifications/broadcast-auth', AuthorizeInboxBroadcast::class)
    ->middleware([RequireXsrfToken::class, 'throttle:30,1,team-inbox-broadcast-auth:'])
    ->name('notifications.broadcast-auth');
