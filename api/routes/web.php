<?php

use App\Http\Controllers\Web\ServeAdminShell;
use Illuminate\Support\Facades\Route;

Route::get('/', ServeAdminShell::class)->name('login');
Route::get('/dashboard', ServeAdminShell::class)->middleware(['auth:web', 'can:access-admin'])->name('dashboard');
