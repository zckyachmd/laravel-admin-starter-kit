<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManageSessions;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ListAccountSessions extends Controller
{
    public function __invoke(Request $request, ManageSessions $sessions): JsonResponse
    {
        return response()->json([
            'data' => $sessions->recent(
                (string) $request->user('web')->getAuthIdentifier(),
                $request->session()->getId(),
            ),
        ]);
    }
}
