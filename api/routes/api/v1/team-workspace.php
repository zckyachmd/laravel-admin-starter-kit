<?php

use App\Http\Controllers\Api\V1\Activity\ListActivity;
use App\Http\Controllers\Api\V1\Activity\RecordPortalVisit;
use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Controllers\Api\V1\Notifications\AuthorizeInboxBroadcast;
use App\Http\Controllers\Api\V1\Notifications\NotificationsController;
use App\Http\Controllers\Api\V1\Teams\ReadTeamWorkspaceNavigation;
use App\Http\Controllers\Api\V1\Teams\TeamAdmissionController;
use App\Http\Controllers\Api\V1\Teams\TeamInvitationReviewController;
use App\Http\Controllers\Api\V1\Teams\TeamOwnershipTransferController;
use App\Http\Controllers\Api\V1\Users\ExportTeamUsers;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireTeamInvitations;
use App\Http\Middleware\RequireXsrfToken;
use App\Support\PublicIds;
use Illuminate\Support\Facades\Route;

Route::group([], __DIR__.'/team-access.php');
Route::get('/workspace-navigation', ReadTeamWorkspaceNavigation::class)->name('workspace-navigation.show');
Route::get('/users/export', ExportTeamUsers::class)->name('users.export');

if (config('auth.access.team_member_admission_allowed') === true) {
    Route::get('/invitations', [TeamInvitationReviewController::class, 'index'])->name('invitations.index');
    Route::post('/invitations/{invitation}/revoke', [TeamInvitationReviewController::class, 'revoke'])->where('invitation', PublicIds::PATTERN)
        ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:10,1,team-invitation-revoke:'])->name('invitations.revoke');
    Route::get('/users/admission', [TeamAdmissionController::class, 'capabilities'])->name('users.admission.show');
    Route::get('/users/admission-candidates', [TeamAdmissionController::class, 'candidates'])
        ->middleware([RequireExpectedAccount::class, 'throttle:12,1,team-admission-candidates:'])->name('users.admission.candidates');
    Route::post('/users/invitations', [TeamAdmissionController::class, 'invite'])
        ->middleware([RequireXsrfToken::class, RequireTeamInvitations::class, 'throttle:6,1,team-invitation-issue:'])->name('users.invitations.store');
    Route::post('/users/admissions', [TeamAdmissionController::class, 'add'])
        ->middleware([RequireXsrfToken::class, 'throttle:6,1,team-member-add:'])->name('users.admissions.store');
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
Route::post('/notifications/presentation', [NotificationsController::class, 'presentForeground'])
    ->middleware([RequireXsrfToken::class, 'throttle:60,1,team-notifications-presentation:'])
    ->name('notifications.presentation');
Route::post('/notifications/broadcast-auth', AuthorizeInboxBroadcast::class)
    ->middleware([RequireXsrfToken::class, 'throttle:30,1,team-inbox-broadcast-auth:'])
    ->name('notifications.broadcast-auth');

Route::get('/ownership-transfer', [TeamOwnershipTransferController::class, 'show'])->name('ownership-transfer.show');
Route::middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,team-ownership-transfer:'])->group(function (): void {
    Route::post('/ownership-transfer', [TeamOwnershipTransferController::class, 'store'])->name('ownership-transfer.store');
    Route::post('/ownership-transfer/{transfer}/accept', [TeamOwnershipTransferController::class, 'accept'])
        ->where('transfer', PublicIds::PATTERN)->name('ownership-transfer.accept');
});
