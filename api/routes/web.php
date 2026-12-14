<?php

use Illuminate\Support\Facades\Route;

$shell = function () {
    $entry = storage_path('app/admin-shell.html');

    abort_unless(is_file($entry), 503);

    $html = file_get_contents($entry);

    abort_if($html === false, 503);

    return response($html, 200, [
        'Content-Type' => 'text/html; charset=UTF-8',
        'Cache-Control' => 'no-store, private',
        'X-Robots-Tag' => 'noindex, nofollow',
    ]);
};

Route::get('/', $shell)->name('login');
Route::get('/dashboard', $shell)->middleware(['auth:web', 'can:access-admin'])->name('dashboard');

Route::prefix('api/v1')->name('api.v1.')->group(function (): void {
    Route::get('/health', fn () => response()->json(['data' => ['status' => 'ok']])
        ->header('Cache-Control', 'no-store')
        ->header('X-Robots-Tag', 'noindex, nofollow'))->name('health');
});

require __DIR__.'/identity.php';
