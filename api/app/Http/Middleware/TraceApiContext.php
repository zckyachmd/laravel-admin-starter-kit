<?php

namespace App\Http\Middleware;

use App\Listeners\TraceApiRequest;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Symfony\Component\HttpFoundation\Response;

final class TraceApiContext
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->is('api', 'api/*', 'up')) {
            return $next($request);
        }

        // Laravel propagates Context to queued jobs and replaces it before each job.
        return Context::scope(
            fn (): Response => $next($request),
            ['request_id' => TraceApiRequest::requestId($request)],
        );
    }
}
