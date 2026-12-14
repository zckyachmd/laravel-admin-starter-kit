<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireRecoveryContext
{
    public static function enabled(): bool
    {
        return config('recovery.enabled') === true
            && config('recovery.delivery') === 'local_log'
            && app()->environment('local', 'testing');
    }

    public function handle(Request $request, Closure $next): Response
    {
        $origin = config('app.url');

        abort_unless(self::enabled()
            && config('app.debug') === false
            && is_string($origin)
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && $request->getSchemeAndHttpHost() === $origin
            && in_array($request->ip(), ['127.0.0.1', '::1'], true), 404);

        $connection = (new User)->getConnection();
        $database = $connection->getDatabaseName();

        abort_unless(match ($connection->getDriverName()) {
            'sqlite' => str_ends_with($database, '.recovery-preview.sqlite')
                || ($database === ':memory:' && app()->runningUnitTests()),
            'mysql' => str_ends_with($database, '_recovery_preview'),
            default => false,
        }, 404);

        if ($request->isMethod('POST')) {
            abort_unless($request->header('Origin') === $origin, 403);
            abort_if($request->user() !== null, 409, __('auth.session_active'));
            abort_unless($request->isJson(), 422);
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'private, no-store');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
