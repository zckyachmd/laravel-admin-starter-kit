<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Platform\Auth\RecoveryAvailability;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireRecoveryContext
{
    public static function availableFor(Request $request): bool
    {
        $origin = config('app.url');
        if (! RecoveryAvailability::enabled() || config('app.debug') !== false || $request->getSchemeAndHttpHost() !== $origin) {
            return false;
        }

        if (! RecoveryAvailability::preview()) {
            return $request->isSecure();
        }

        if (preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) !== 1
            || ! in_array($request->ip(), ['127.0.0.1', '::1'], true)) {
            return false;
        }

        $connection = (new User)->getConnection();
        $database = $connection->getDatabaseName();

        return match ($connection->getDriverName()) {
            'sqlite' => str_ends_with($database, '.recovery-preview.sqlite')
                || ($database === ':memory:' && app()->runningUnitTests()),
            'mysql', 'pgsql' => str_ends_with($database, '_recovery_preview'),
            default => false,
        };
    }

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(self::availableFor($request), 404);

        if ($request->isMethod('POST')) {
            abort_unless($request->header('Origin') === config('app.url'), 403);
            abort_if($request->user() !== null, 409, __('auth.session_active'));
            abort_unless($request->isJson(), 422);
        }

        return $next($request);
    }
}
