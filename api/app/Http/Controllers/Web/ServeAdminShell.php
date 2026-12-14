<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use Illuminate\Http\Response;

class ServeAdminShell extends Controller
{
    public function __invoke(): Response
    {
        $entry = storage_path('app/admin-shell.html');

        abort_unless(is_file($entry), 503);

        $html = file_get_contents($entry);

        abort_if($html === false, 503);

        return response($html, 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
