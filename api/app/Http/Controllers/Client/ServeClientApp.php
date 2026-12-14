<?php

namespace App\Http\Controllers\Client;

use App\Http\Controllers\Controller;
use Illuminate\Http\Response;

class ServeClientApp extends Controller
{
    public function __invoke(): Response
    {
        $entry = storage_path('app/client/index.html');

        abort_unless(is_file($entry) && is_readable($entry), 503);

        $html = file_get_contents($entry);

        abort_if($html === false, 503);

        return response(str_replace(
            'name="portal-prefix" content="portal"',
            'name="portal-prefix" content="'.e(config()->string('portal.prefix')).'"',
            $html,
        ), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
