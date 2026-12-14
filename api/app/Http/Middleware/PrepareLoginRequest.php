<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class PrepareLoginRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_if($request->user() !== null, 409, __('auth.session_active'));

        $request->merge(['remember' => false]);

        if (is_string($password = $request->input('password'))
            && (strlen($password) > 72 || str_contains($password, "\0"))) {
            throw ValidationException::withMessages(['email' => [__('auth.failed')]]);
        }

        return $next($request);
    }
}
