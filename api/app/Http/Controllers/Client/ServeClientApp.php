<?php

namespace App\Http\Controllers\Client;

use App\Http\Controllers\Controller;
use App\Http\Middleware\RequireRecoveryContext;
use App\Platform\Auth\PasskeySignInContext;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class ServeClientApp extends Controller
{
    public function __invoke(Request $request): Response
    {
        $entry = storage_path('app/client/index.html');

        abort_unless(is_file($entry) && is_readable($entry), 503);

        $html = file_get_contents($entry);

        abort_if($html === false, 503);

        $recovery = RequireRecoveryContext::availableFor($request)
            ? (RequireRecoveryContext::preview() ? 'preview' : 'email')
            : 'off';
        if (PasskeySignInContext::available($request)) {
            $html = str_replace('name="passkey-sign-in" content="disabled"', 'name="passkey-sign-in" content="enabled"', $html);
        }

        return response(str_replace(
            ['name="portal-prefix" content="portal"', 'name="account-password-recovery" content="off"'],
            ['name="portal-prefix" content="'.e(config()->string('portal.prefix')).'"', 'name="account-password-recovery" content="'.$recovery.'"'],
            $html,
        ), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
