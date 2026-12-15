<?php

namespace App\Listeners;

use Illuminate\Foundation\Http\Events\RequestHandled;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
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

        $method = $request->getRealMethod();
        $route = $request->route();
        $started = $request->server('REQUEST_TIME_FLOAT');
        try {
            Log::log($status >= 500 ? 'warning' : 'info', 'portal.http.request', [
                'request_id' => $id,
                'method' => in_array($method, ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], true) ? $method : 'OTHER',
                'route' => $route?->getName() ?? $route?->uri() ?? 'unmatched',
                'status' => $status,
                'duration_ms' => is_numeric($started) ? max(0, (int) round((microtime(true) - (float) $started) * 1000)) : null,
            ]);
        } catch (Throwable) {
            // A failing log sink must not replace a completed HTTP response.
        }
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
