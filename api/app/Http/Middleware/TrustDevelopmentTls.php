<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class TrustDevelopmentTls
{
    public function handle(Request $request, Closure $next): Response
    {
        // Only the local Docker web service can assert its TLS termination.
        if (app()->environment('local') && config('app.dev_tls_proxy') === 'web'
            && $request->headers->all('X-Forwarded-Proto') === ['https']
            && config('app.url') === 'https://'.$request->getHttpHost()
            && in_array($request->server('REMOTE_ADDR'), gethostbynamel('web') ?: [], true)) {
            $request->server->set('HTTPS', 'on');
            $request->attributes->set(self::class, true);
        }

        return $next($request);
    }
}
