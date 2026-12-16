<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireExpectedAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        $account = $request->user('web');
        abort_if($account === null, 401);
        abort_unless($request->header('X-Expected-Account') === (string) $account->getAuthIdentifier(), 409);

        return $next($request);
    }
}
