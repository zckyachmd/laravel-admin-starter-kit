<?php

namespace App\Http\Controllers\Api\V1\System;

use App\Listeners\TraceApiRequest;
use App\Platform\PortalPaths;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final class ReportClientError
{
    private const array PAGES = ['dashboard', 'account', 'users', 'settings', 'diagnostics', 'help', 'activity', 'audit'];

    public function __invoke(Request $request): Response
    {
        abort_unless($request->isJson(), 415);
        abort_if(strlen($request->getContent()) > 1024, 413);

        $event = Validator::make($request->json()->all(), [
            'event_id' => ['required', 'string', 'uuid:4'],
            'module' => ['required', 'string', Rule::in(['portal', 'dashboard', 'account', 'users', 'settings', 'diagnostics', 'help', 'notifications', 'auth', 'activity', 'audit', 'access', 'health'])],
            'page' => ['sometimes', 'prohibited_unless:kind,api_server_error', 'string', Rule::in(self::PAGES)],
            'kind' => ['required', 'string', Rule::in(['render_error', 'runtime_error', 'unhandled_rejection', 'api_server_error'])],
            'api_request_id' => ['prohibited_unless:kind,api_server_error', 'sometimes', 'string', 'regex:/\A[a-f0-9]{32}\z/'],
            'status' => ['required_if:kind,api_server_error', 'prohibited_unless:kind,api_server_error', 'integer:strict', 'between:500,599'],
        ])->validate();

        $page = $event['kind'] === 'api_server_error' ? ($event['page'] ?? null) : $event['module'];
        unset($event['page']);

        try {
            Log::warning('portal.client.error', [
                'request_id' => TraceApiRequest::requestId($request),
                'actor_id' => $request->user()?->getAuthIdentifier(),
                ...$event,
                'page_template' => in_array($page, self::PAGES, true)
                    ? PortalPaths::path($page)
                    : null,
                'error_message' => match ($event['kind']) {
                    'render_error' => 'Portal screen failed to render.',
                    'runtime_error' => 'Unexpected JavaScript runtime error.',
                    'unhandled_rejection' => 'A browser operation failed without an error handler.',
                    'api_server_error' => 'The browser received an API server error.',
                },
            ]);
        } catch (Throwable) {
            // Client observability must not generate a secondary user-facing failure.
        }

        return response()->noContent();
    }
}
