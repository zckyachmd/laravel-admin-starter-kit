<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use Illuminate\Http\Response;

class FrontendController extends Controller
{
    public function __invoke(): Response
    {
        $entry = storage_path('app/frontend/index.html');

        abort_unless(is_file($entry) && is_readable($entry), 503);

        $html = file_get_contents($entry);

        abort_if($html === false, 503);

        return response(str_replace(
            'name="portal-prefix" content="admin"',
            'name="portal-prefix" content="'.e(config()->string('portal.prefix')).'"',
            $html,
        ), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
