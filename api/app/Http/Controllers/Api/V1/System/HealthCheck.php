<?php

namespace App\Http\Controllers\Api\V1\System;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

class HealthCheck extends Controller
{
    public function __invoke(): JsonResponse
    {
        return response()->json(['data' => ['status' => 'ok']])
            ->header('Cache-Control', 'no-store')
            ->header('X-Robots-Tag', 'noindex, nofollow');
    }
}
