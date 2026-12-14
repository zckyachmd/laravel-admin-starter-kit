<?php

namespace App\Http\Controllers\Portal\System;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadDiagnostics
{
    public function __invoke(Request $request): JsonResponse
    {
        $origin = $request->header('Origin');
        abort_if($origin !== null && $origin !== $request->getSchemeAndHttpHost(), 403, __('auth.origin'));

        // Do not start a second connection or an unbounded dependency probe.
        return response()->json(['data' => ['application' => 'ok', 'database' => 'not_checked']]);
    }
}
