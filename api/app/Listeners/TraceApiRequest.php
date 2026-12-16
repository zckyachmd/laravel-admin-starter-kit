<?php

namespace App\Listeners;

use Illuminate\Foundation\Http\Events\RequestHandled;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use PDOException;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class TraceApiRequest
{
    public function handle(RequestHandled $event): void
    {
        $request = $event->request;
        if (! $request->is('api', 'api/*', 'up')) {
            return;
        }

        $id = self::requestId($request);
        $event->response->headers->set('X-Request-ID', $id);
        $status = $event->response->getStatusCode();
        if ($status < 400 && $request->is('up', 'api/v1/health')) {
            return;
        }

        $context = self::fields($request, $status);
        $context['error_message'] = match ($status) {
            400 => 'Malformed API request.',
            401 => 'Authentication required.',
            403 => 'Access denied.',
            404 => 'Route or resource not found.',
            405 => 'Method not allowed.',
            419 => 'Session or CSRF token expired or invalid.',
            422 => 'Request validation failed.',
            429 => 'Request rate limit exceeded.',
            default => $status >= 500 ? 'API request failed on the server.' : ($status >= 400 ? 'API request rejected.' : null),
        };

        try {
            Log::log($status >= 500 ? 'warning' : 'info', 'portal.http.request', $context);
        } catch (Throwable) {
            // A failing log sink must not replace a completed HTTP response.
        }
    }

    public static function logFailure(Request $request, int $status, Throwable $exception): void
    {
        $context = self::fields($request, $status);
        $context['exception_kind'] = match (true) {
            $exception instanceof PDOException => 'database',
            $exception instanceof HttpExceptionInterface => 'http',
            $exception instanceof RuntimeException => 'runtime',
            $exception instanceof \Error => 'php_error',
            default => 'application',
        };

        $context['error_message'] = match ($context['exception_kind']) {
            'database' => 'Database operation failed.',
            'http' => 'API request terminated with a server error.',
            'runtime' => 'API runtime operation failed.',
            'php_error' => 'PHP execution failed while handling the API request.',
            default => 'Unexpected API application error.',
        };

        $event = 'portal.http.error';
        if ($exception instanceof PDOException) {
            // Never include the SQL, bindings, driver message, or stack trace.
            $event = 'portal.http.database_failure';
            $sqlstate = (string) $exception->getCode();
            $context['sqlstate'] = preg_match('/\A[A-Z0-9]{5}\z/', $sqlstate) === 1 ? $sqlstate : null;
            $context['error_message'] = match (substr($context['sqlstate'] ?? '', 0, 2)) {
                '08' => 'Database operation failed: connection exception.',
                '23' => 'Database operation failed: integrity constraint violation.',
                '40' => 'Database operation failed: transaction rolled back.',
                default => $context['error_message'],
            };
        }

        try {
            Log::error($event, $context);
        } catch (Throwable) {
            // Reporting must not obscure the original HTTP failure.
        }
    }

    /**
     * @return array{request_id: string, method: string, route: string, route_template: string|null, module: string, status: int, duration_ms: int|null}
     */
    private static function fields(Request $request, int $status): array
    {
        $method = $request->getRealMethod();
        $route = $request->route();
        $name = $route?->getName() ?? $route?->uri() ?? 'unmatched';
        $module = match (true) {
            $request->is('up') || $name === 'api.v1.health' => 'health',
            str_starts_with($name, 'api.v1.auth.') => 'auth',
            str_starts_with($name, 'api.v1.account.') => 'account',
            str_starts_with($name, 'api.v1.portal.notifications.'), str_starts_with($name, 'api.v1.teams.notifications.'), str_starts_with($name, 'api.v1.portal.push.') => 'notifications',
            // The catalog and assignment routes have a different naming prefix from other access operations.
            in_array($name, [
                'api.v1.portal.access-catalog',
                'api.v1.teams.users.role-assignment.index',
                'api.v1.teams.users.role-assignment.update',
                'api.v1.portal.users.custom-roles.index',
                'api.v1.portal.users.custom-roles.update',
            ], true),
            str_starts_with($name, 'api.v1.portal.access.'),
            str_starts_with($name, 'api.v1.portal.access-requests.'),
            str_starts_with($name, 'api.v1.teams.access-requests.'),
            str_starts_with($name, 'api.v1.teams.roles.') => 'access',
            str_starts_with($name, 'api.v1.portal.users.'), str_starts_with($name, 'api.v1.teams.users.') => 'users',
            str_starts_with($name, 'api.v1.portal.settings.') => 'settings',
            str_starts_with($name, 'api.v1.portal.activity.'), str_starts_with($name, 'api.v1.teams.activity.') => 'activity',
            str_starts_with($name, 'api.v1.portal.audit-trail.'), str_starts_with($name, 'api.v1.teams.audit-trail.') => 'audit',
            str_starts_with($name, 'api.v1.portal.diagnostics.') => 'diagnostics',
            str_starts_with($name, 'api.v1.portal.client-errors.') => 'telemetry',
            str_starts_with($name, 'api.v1.portal.') => 'portal',
            default => 'api',
        };
        $started = $request->server('REQUEST_TIME_FLOAT');

        return [
            'request_id' => self::requestId($request),
            'method' => in_array($method, ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], true) ? $method : 'OTHER',
            'route' => substr($name, 0, 160),
            'route_template' => $route === null ? null : substr('/'.ltrim($route->uri(), '/'), 0, 160),
            'module' => $module,
            'status' => $status,
            'duration_ms' => is_numeric($started) ? max(0, (int) round((microtime(true) - (float) $started) * 1000)) : null,
        ];
    }

    public static function requestId(Request $request): string
    {
        $id = $request->attributes->get(self::class);
        if (is_string($id)) {
            return $id;
        }

        // Only the FastCGI parameter set at the edge is trusted, never an HTTP header.
        $edgeId = $request->server('PORTAL_REQUEST_ID');
        $id = is_string($edgeId) && preg_match('/\A[a-f0-9]{32}\z/', $edgeId) === 1
            ? $edgeId
            : bin2hex(random_bytes(16));
        $request->attributes->set(self::class, $id);

        return $id;
    }
}
