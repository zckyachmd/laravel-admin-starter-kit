<?php

use App\Http\Controllers\Api\V1\Portal\Access\RoleDefinitionsController;
use App\Http\Middleware\RequireXsrfToken;
use Illuminate\Support\Facades\Route;

Route::get('/roles', [RoleDefinitionsController::class, 'index'])->name('roles.index');
Route::middleware([RequireXsrfToken::class, 'throttle:6,1,portal-role-definitions:'])->group(function (): void {
    Route::post('/roles', [RoleDefinitionsController::class, 'store'])->name('roles.store');
    Route::patch('/roles/{role}', [RoleDefinitionsController::class, 'update'])
        ->where('role', '[1-9][0-9]*')->name('roles.update');
});
