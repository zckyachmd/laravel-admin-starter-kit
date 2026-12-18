<?php

use App\Http\Controllers\Api\V1\Access\TeamAccessController;
use App\Http\Controllers\Api\V1\Teams\TeamPresenceController;
use App\Http\Controllers\Api\V1\Users\ListTeamUsers;
use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use App\Support\PublicIds;
use Illuminate\Support\Facades\Route;

// Mounted by the validated Teams route group.
Route::get('/users', ListTeamUsers::class)->name('users.index');
Route::get('/users/presence', [TeamPresenceController::class, 'snapshot'])
    ->middleware([RequireExpectedAccount::class, 'throttle:60,1,team-member-presence:'])->name('users.presence.show');
Route::post('/users/presence/broadcast-auth', [TeamPresenceController::class, 'authorizeChannel'])
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:30,1,team-member-presence-auth:'])->name('users.presence.broadcast-auth');
Route::get('/roles', [TeamAccessController::class, 'roles'])->name('roles.index');
Route::get('/users/{user}/role-assignment', [TeamAccessController::class, 'assignments'])
    ->where('user', PublicIds::PATTERN)->name('users.role-assignment.index');

Route::middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,team-role-definition:'])->group(function (): void {
    Route::post('/roles', [TeamAccessController::class, 'store'])->name('roles.store');
    Route::patch('/roles/{role}', [TeamAccessController::class, 'update'])
        ->where('role', '[1-9][0-9]{0,17}')->name('roles.update');
});
Route::put('/users/{user}/role-assignment', [TeamAccessController::class, 'assign'])
    ->middleware([RequireXsrfToken::class, RequireExpectedAccount::class, 'throttle:6,1,team-role-assignment:'])
    ->where('user', PublicIds::PATTERN)->name('users.role-assignment.update');
Route::delete('/users/{user}', [TeamAccessController::class, 'removeMember'])
    ->middleware([RequireXsrfToken::class, 'throttle:6,1,team-member-removal:'])
    ->where('user', PublicIds::PATTERN)->name('users.destroy');
